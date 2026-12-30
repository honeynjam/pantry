"""Time to content when reloading a page that was open before, files cached (docs/internal/IMPROVEMENTS.md).

Unlike page-ready.py it stays in one tab, so what the device kept from the last visit counts too. Run it through
topo-proxy.mjs; without delays every page looks fast.

    python3 scripts/perf/reload.py http://localhost:3340 owner.json [--runs 7] [--only board] [--json out.json]
"""
import json
import statistics
import sys

from playwright.sync_api import sync_playwright

BASE, STATE = sys.argv[1], sys.argv[2]


def option(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


RUNS, ONLY, OUT = int(option("--runs", 7)), option("--only"), option("--json")
ROW = "[data-issue-id]"
PAGES = {
    "home": ("/", "main a[href^='/issues/']"),
    "my issues": ("/my-issues", ROW),
    "list (173 rows)": ("/spaces/OPS", ROW),
    "list (621 rows)": ("/spaces/PAN", ROW),
    "board (173 cards)": ("/spaces/OPS/board", ROW),
    "issue": ("/issues/OPS-60", "[data-slot=markdown-editor] .ProseMirror"),
}
# Checked in every frame, from inside the page: asking from outside is too late whenever the page is busy.
READY = """(selector) => new Promise((done) => {
  const look = () => {
    if ([...document.querySelectorAll(selector)].some((el) => el.getClientRects().length))
      requestAnimationFrame(() => done(Math.round(performance.now())));
    else requestAnimationFrame(look);
  };
  look();
})"""


def main():
    results = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_context(storage_state=STATE, viewport={"width": 1440, "height": 900}).new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)[:200]))
        for name, (path, selector) in PAGES.items():
            if ONLY and ONLY not in name:
                continue
            page.goto(BASE + path)
            page.evaluate(READY, selector)
            page.wait_for_timeout(3000)  # the last visit is saved when the browser is idle
            samples = []
            for _ in range(RUNS):
                page.goto(BASE + path, wait_until="commit")
                samples.append(page.evaluate(READY, selector))
                page.wait_for_timeout(2500)
            results[name] = samples
            print(f"{name:20} {statistics.median(samples):>6} ms  {samples}", flush=True)
        browser.close()
    if errors:
        print("page errors:", len(errors), errors[:3])
    if OUT:
        with open(OUT, "w") as file:
            json.dump(results, file, indent=1)


main()
