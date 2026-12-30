"""Moving around inside the open app: from the click or key to the new content on screen (docs/internal/IMPROVEMENTS.md).

Also counts what each move downloads: kilobytes over the live connection, and requests to the web server. Run it
through topo-proxy.mjs; without delays the waits for a server don't show.

    python3 scripts/perf/nav.py http://localhost:3340 owner.json [--runs 7] [--cpu 1] [--hover 120] [--json out.json]

--hover is how long the pointer rests on something before the click, in ms. People rest there; 0 is the worst case.
"""
import json
import statistics
import sys

from playwright.sync_api import sync_playwright

BASE, STATE = sys.argv[1], sys.argv[2]


def option(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


RUNS, HOVER, CPU, OUT = int(option("--runs", 7)), int(option("--hover", 120)), float(option("--cpu", 1)), option("--json")

# The clock starts at the event itself. `blank` is how long neither the old nor the new content was there.
WATCH = """
window.__watch = (isNew, isOld) => {
  window.__result = null;
  const fresh = new Function("return " + isNew), old = new Function("return " + isOld);
  let start = null, gone = null;
  const on = (event) => { start ??= event.timeStamp; };
  for (const type of ["mousedown", "keydown"]) addEventListener(type, on, { capture: true });
  const look = () => {
    if (start !== null) {
      const now = performance.now();
      if (fresh()) {
        requestAnimationFrame(() => { // painted by the next frame
          window.__result = { ms: Math.round(performance.now() - start), blank: gone === null ? 0 : Math.round(now - gone) };
          for (const type of ["mousedown", "keydown"]) removeEventListener(type, on, { capture: true });
        });
        return;
      }
      if (gone === null && !old()) gone = now;
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
"""
ROWS, EDITOR = "[data-issue-id]", "[data-slot=markdown-editor] .ProseMirror"


def visible(selector):
    return f"[...document.querySelectorAll({json.dumps(selector)})].some((el) => el.getClientRects().length)"


def at(path):
    return f"location.pathname === {json.dumps(path)}"


# The checks are strict on purpose: with instant screens a loose one still finds the screen that is about to go.
def heading(text):
    return f"[...document.querySelectorAll('h1')].some((el) => el.textContent === {json.dumps(text)} && el.getClientRects().length)"


def view(name):
    return visible(f"nav[aria-label='Space views'] a[aria-current=page][aria-label={name}]")


def rows_of(key):
    return visible(f"[data-issue-id] a[href^='/issues/{key}-']")


def list_of(key):
    return f"{at(f'/spaces/{key}')} && {view('List')} && {rows_of(key)} && !{visible(EDITOR)}"


def board_of(key):
    return f"{at(f'/spaces/{key}/board')} && {view('Board')} && {rows_of(key)}"


def main():
    results, errors, requests, received = {}, [], [], [0]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(storage_state=STATE, viewport={"width": 1440, "height": 900})
        context.add_init_script(WATCH)
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)[:300]))
        page.on("request", lambda request: "/_next/static" in request.url or requests.append(request.url))
        cdp = context.new_cdp_session(page)
        cdp.send("Network.enable")

        def on_frame(event):
            received[0] += len(event["response"]["payloadData"])

        cdp.on("Network.webSocketFrameReceived", on_frame)

        def move(name, act, is_new, is_old="true"):
            page.wait_for_timeout(700)
            received[0] = 0
            requests.clear()
            page.evaluate("([a, b]) => window.__watch(a, b)", [is_new, is_old])
            act()
            result = page.wait_for_function("window.__result", timeout=60000).json_value()
            page.wait_for_timeout(150)
            results.setdefault(name, []).append({**result, "kB": round(received[0] / 1024), "requests": len(requests)})

        def click(selector, **options):
            selector += " >> visible=true"
            if HOVER:
                page.hover(selector, **options)
                page.wait_for_timeout(HOVER)
            page.click(selector, **options)

        def open_list(key):
            page.goto(f"{BASE}/spaces/{key}")
            page.wait_for_selector(ROWS, timeout=60000)
            page.wait_for_timeout(1500)

        def sidebar(key):
            return lambda: click(f"a[href='/spaces/{key}']")

        cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
        for key, size in (("OPS", "173 rows"), ("PAN", "621 rows")):
            open_list(key)
            links = page.eval_on_selector_all(
                "[data-issue-id] a[data-issue-focus]", "(all) => all.slice(2, 14).map((a) => a.getAttribute('href'))"
            )
            tabs = f"main a[href='/spaces/{key}'], header a[href='/spaces/{key}']"
            for run in range(RUNS):
                link = links[run % len(links)]
                row = f"[data-issue-id] a[data-issue-focus][href='{link}']"
                move(f"open an issue ({size})", lambda: click(row, position={"x": 5, "y": 5}), f"{at(link)} && {visible(EDITOR)}", visible(ROWS))
                move(f"back to the list ({size})", lambda: page.keyboard.press("Escape"), list_of(key), visible(EDITOR))
                move(f"list to board ({size})", lambda: click(f"a[href='/spaces/{key}/board']"), board_of(key), visible(ROWS))
                move(f"board to list ({size})", lambda: click(tabs), list_of(key), visible(ROWS))
        open_list("OPS")
        for _ in range(RUNS):
            move("another space (300 rows)", sidebar("WEB"), list_of("WEB"), visible(ROWS))
            move("another space (173 rows)", sidebar("OPS"), list_of("OPS"), visible(ROWS))
            move("space to My issues", lambda: click("a[href='/my-issues']"), f"{at('/my-issues')} && {heading('My issues')} && {visible(ROWS)}")
            mine = visible("#home-mine") + " && " + visible("main a[href^='/issues/']")
            move("My issues to Home", lambda: click("a[href='/']"), f"{at('/')} && {mine}", visible(ROWS))
            # An address means the list of members is really there.
            settings = "location.pathname.startsWith('/settings/') && document.querySelector('main')?.innerText.includes('@')"
            move("Home to Settings", lambda: click("a[href^='/settings']"), f"{settings} && {heading('Settings')}")
            move("Settings to a space", sidebar("OPS"), list_of("OPS"))
        browser.close()

    for name, samples in results.items():
        ms, blank, size = (statistics.median(sample[key] for sample in samples) for key in ("ms", "blank", "kB"))
        times = [sample["ms"] for sample in samples]
        print(f"{name:28} {ms:>5} ms  blank {blank:>4}  {size:>5} kB  {samples[-1]['requests']} requests  {times}")
    print("page errors:", len(errors), errors[:3])
    if OUT:
        with open(OUT, "w") as file:
            json.dump(results, file, indent=1)


main()
