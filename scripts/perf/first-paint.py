"""What Home shows while it opens, and when (docs/internal/IMPROVEMENTS.md).

Page-ready.py says when the content is there; this one says what people look at until then. It samples every frame from the
start of the navigation: blank, "Loading…", the sidebar, the figures, my issues. Median of N per case.

  first visit   signed in, but nothing kept on this device
  coming back   Home was opened on this device before
  signed out    no session

    python3 scripts/perf/first-paint.py http://localhost:3340 owner-state.json [--runs 7] [--cpu 1] [--json out.json]

Put scripts/perf/slow-proxy.mjs in front of the web app and the backend, or the round trips cost nothing.
"""
import json
import statistics
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
STATE = sys.argv[2]
RUNS = int(sys.argv[sys.argv.index("--runs") + 1]) if "--runs" in sys.argv else 7
CPU = float(sys.argv[sys.argv.index("--cpu") + 1]) if "--cpu" in sys.argv else 1.0
OUT = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None

# Runs before the page's own scripts. Times are since the navigation started.
WATCH = """
(() => {
  const seen = (window.__seen = {});
  const mark = (name) => { if (!(name in seen)) seen[name] = Math.round(performance.now()); };
  const look = () => {
    const main = document.querySelector("main") ?? document.body;
    if (main) {
      const busy = [...document.querySelectorAll("[aria-busy=true] span")].find((el) => el.textContent.startsWith("Loading"));
      if (busy && Number(getComputedStyle(busy).opacity) > 0.05) mark("loadingText");
      if (document.querySelector("[aria-label=Main]")) mark("sidebar");
      const open = [...document.querySelectorAll("dt")].find((el) => el.textContent === "Open");
      if (open) mark("home");
      if (open && /\\d/.test(open.nextElementSibling?.textContent ?? "")) mark("figures");
      if (document.querySelector("main a[href^='/issues/']")) mark("issues");
      if (document.querySelector("#sign-in-email")) mark("signIn");
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
})();
"""
STEPS = ("loadingText", "sidebar", "home", "figures", "issues", "signIn")


def main():
    results = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()

        def measure(label, context, done, fresh):
            page = context.new_page()
            page.add_init_script(WATCH)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            context.new_cdp_session(page).send("Emulation.setCPUThrottlingRate", {"rate": CPU})
            page.goto(BASE)  # fills the HTTP cache, and whatever the app keeps on the device
            page.wait_for_function(f"window.__seen.{done} !== undefined", timeout=60000)
            page.wait_for_timeout(2500)
            samples = []
            for _ in range(RUNS):
                if fresh:
                    page.evaluate("localStorage.clear()")
                page.goto("about:blank")
                page.goto(BASE)
                page.wait_for_function(f"window.__seen.{done} !== undefined", timeout=60000)
                page.wait_for_timeout(1500)
                samples.append(page.evaluate("window.__seen"))
            page.close()
            results[label] = {
                step: statistics.median([s[step] for s in samples if step in s])
                for step in STEPS
                if any(step in s for s in samples)
            }
            results[label]["loadingShown"] = f"{sum('loadingText' in s for s in samples)}/{RUNS}"
            if errors:
                results[label]["errors"] = errors[:3]

        viewport = {"width": 1440, "height": 900}
        signed_in = browser.new_context(storage_state=STATE, viewport=viewport)
        measure("first visit", signed_in, "issues", True)
        measure("coming back", signed_in, "issues", False)
        measure("signed out", browser.new_context(viewport=viewport), "signIn", False)
        browser.close()
    for label, value in results.items():
        print(f"{label:12}", "  ".join(f"{k} {v}" for k, v in value.items()))
    if OUT:
        with open(OUT, "w") as handle:
            json.dump(results, handle, indent=2)


if __name__ == "__main__":
    main()
