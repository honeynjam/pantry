"""How long a tab that slept shows old data (docs/internal/IMPROVEMENTS.md, PAN-67).

The tab sleeps the way a computer makes it: no timer runs, the connection is dead but looks open, and what's sent into
it gets no answer. Meanwhile an issue in the list gets another title, for every tab its own. From the moment the tab is
visible again it's timed until that title shows. Run it through topo-proxy.mjs. It renames issues: only use a test
database, and not two of these on one list at a time.

    python3 scripts/perf/wake.py http://localhost:3340 owner.json [--asleep 120] [--clock stops|runs] [--runs 5]
        [--offline 0 [--unnoticed]] [--browser chromium] [--path /spaces/OPS] [--json out.json]

--asleep   seconds. Over 900 the sign-in token has run out too. Up to 120 the clock is moved, longer is really waited.
--clock    stops: timers stand still while asleep, as in Chrome on a Mac. runs: they're all overdue, as on Windows.
--offline  seconds after waking until the network is back. The browser knows, unless --unnoticed: then it says it's
           online the whole time, as with a VPN that has to connect again.
"""
import json
import socket
import statistics
import sys
import threading
import time
import urllib.request

from playwright.sync_api import sync_playwright

BASE, STATE = sys.argv[1], sys.argv[2]


def option(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


ASLEEP, CLOCK, RUNS = float(option("--asleep", 120)), option("--clock", "stops"), int(option("--runs", 5))
UNNOTICED = "--unnoticed" in sys.argv
OFFLINE, PATH = float(option("--offline", 0)), option("--path", "/spaces/OPS")
MOVED = ASLEEP if ASLEEP <= 120 else 0  # the rest is really waited: the server decides whether a token has run out

SLEEPER = """(() => {
  const { setTimeout: later, clearTimeout: never, WebSocket: Socket } = window;
  const now = performance.now.bind(performance), date = Date.now;
  let moved = 0, stood = 0, since = 0, hidden = false, offline = false, next = 1e9;
  Object.defineProperty(navigator, "onLine", { get: () => !offline });
  const timers = new Map();
  const arm = (id, t) => { t.from = now(); t.real = later(() => {
    if (t.every === undefined) timers.delete(id); else { t.left = t.every; arm(id, t); }
    t.run();
  }, t.left); };
  const add = (run, ms, args, every) => {
    const id = next++, t = { run: () => typeof run === "function" && run(...args), left: Number(ms) || 0, every };
    timers.set(id, t);
    if (!since) arm(id, t);
    return id;
  };
  window.setTimeout = (run, ms, ...args) => add(run, ms, args);
  window.setInterval = (run, ms, ...args) => add(run, ms, args, Number(ms) || 0);
  window.clearTimeout = window.clearInterval = (id) => {
    const t = timers.get(id);
    if (t) { never(t.real); timers.delete(id); } else never(id);
  };
  Date.now = () => date() + moved;
  performance.now = () => now() - stood;
  Object.defineProperty(document, "visibilityState", { get: () => (hidden ? "hidden" : "visible") });
  Object.defineProperty(document, "hidden", { get: () => hidden });
  const seen = () => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  window.__log = [];
  window.__sleep = () => {
    hidden = true; seen(); since = now();
    for (const t of timers.values()) { never(t.real); t.left -= now() - t.from; }
  };
  window.__wake = (seconds, clockRuns, away) => {
    moved += seconds * 1000;
    const slept = now() - since;
    if (clockRuns) stood -= seconds * 1000; else stood += slept;
    since = 0; window.__log = []; window.__woke = now();
    for (const [id, t] of timers) { if (clockRuns) t.left -= slept + seconds * 1000; t.left = Math.max(0, t.left); arm(id, t); }
    if (away) {
      offline = true; window.dispatchEvent(new Event("offline"));
      later(() => { offline = false; window.dispatchEvent(new Event("online")); }, away * 1000);
    }
    hidden = false; seen(); window.dispatchEvent(new Event("focus"));
  };
  window.__seen = (text) => new Promise((done) => {
    const look = () => document.querySelector("main")?.textContent.includes(text)
      ? requestAnimationFrame(() => done([Math.round(now() - window.__woke), window.__log])) : requestAnimationFrame(look);
    look();
  });
  const log = (what) => window.__log.push([Math.round(now() - window.__woke), what]);
  window.WebSocket = class extends Socket {
    constructor(url, ...rest) {
      super(url.replace(/:\\d+\\//, `:${window.__relay}/`), ...rest);
      log("connects");
      this.addEventListener("message", (m) => log(JSON.parse(m.data).type));
    }
    send(data) { log("> " + JSON.parse(data).type); super.send(data); }
  };
  const ask = window.fetch;
  window.fetch = (...a) => { log("asks " + new URL(a[0]?.url ?? a[0], location.href).pathname); return ask(...a); };
})()"""


class Relay:
    """Passes the live connection on. `cut` leaves what's open now open, and dead."""

    def __init__(self, target):
        self.target, self.lives, self.away = target, [], False
        self.server = socket.create_server(("127.0.0.1", 0))
        self.port = self.server.getsockname()[1]
        threading.Thread(target=self.listen, daemon=True).start()

    def listen(self):
        while True:
            near = self.server.accept()[0]
            if self.away:
                near.close()
                continue
            far = socket.create_connection(("127.0.0.1", self.target))
            life = {"on": True}
            self.lives.append(life)
            for one in (near, far):
                one.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            for a, b in ((near, far), (far, near)):
                threading.Thread(target=self.carry, args=(a, b, life), daemon=True).start()

    def carry(self, a, b, life):
        try:
            while data := a.recv(65536):
                if life["on"]:
                    b.sendall(data)
            if life["on"]:
                b.shutdown(socket.SHUT_WR)
        except OSError:
            pass

    def cut(self):
        for life in self.lives:
            life["on"] = False
        self.lives = []


def convex(url, token, kind, path, args):
    body = json.dumps({"path": path, "args": args, "format": "json"}).encode()
    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {token}"}
    with urllib.request.urlopen(urllib.request.Request(f"{url}/api/{kind}", body, headers)) as answer:
        result = json.load(answer)
    if result["status"] != "success":
        raise RuntimeError(result)
    return result["value"]


def main():
    with sync_playwright() as p:
        browser = getattr(p, option("--browser", "chromium")).launch()
        context = browser.new_context(storage_state=STATE, viewport={"width": 1440, "height": 900})
        first, found = context.new_page(), []
        first.on("websocket", lambda ws: found.append(ws.url))
        first.goto(BASE + PATH)
        first.wait_for_selector("main [data-issue-id] a[data-issue-focus]")
        links = first.eval_on_selector_all("main [data-issue-id] a[data-issue-focus]", "(all) => all.map((a) => a.pathname)")
        url = found[0].replace("ws", "http", 1).split("/api/")[0]
        first.close()
        token = lambda: context.request.get(BASE + "/api/auth/convex/token").json()["token"]
        issues = [
            convex(url, token(), "query", "issues:get", {"key": link.split("/")[-1]})["issue"]["_id"]
            for link in links[:RUNS]
        ]

        # Every tab has its own connection to cut, so several can sleep through the same 15 minutes.
        tabs = []
        for _ in range(RUNS):
            relay, page = Relay(int(url.rsplit(":", 1)[1])), context.new_page()
            page.add_init_script(f"window.__relay = {relay.port}")
            page.add_init_script(SLEEPER)
            page.goto(BASE + PATH)
            page.wait_for_selector("main [data-issue-id] a[data-issue-focus]")
            page.wait_for_timeout(3000)
            relay.cut()
            page.evaluate("() => window.__sleep()")
            tabs.append((relay, page))
        time.sleep(ASLEEP if not MOVED else 1)

        samples = []
        for n, (relay, page) in enumerate(tabs):
            title = f"Renamed {n} at {int(time.time())}"
            convex(url, token(), "mutation", "issues:update", {"issueId": issues[n], "title": title})
            if OFFLINE:
                relay.away = True
                page.route("**/api/auth/**", lambda route: route.abort())
            page.evaluate("(how) => window.__wake(...how)", [MOVED, CLOCK == "runs", 0 if UNNOTICED else OFFLINE])
            if OFFLINE:
                page.wait_for_timeout(OFFLINE * 1000 - 100)
                relay.away = False
                page.unroute("**/api/auth/**")
            page.set_default_timeout(90_000)
            took, log = page.evaluate("(title) => window.__seen(title)", title)
            samples.append(took)
            if n == 0 or "--log" in sys.argv:
                print("  ".join(f"{at} {what}" for at, what in log if at <= took), flush=True)
            page.close()
        print(f"asleep {ASLEEP:.0f} s, clock {CLOCK}: {statistics.median(samples):.0f} ms  {samples}")
        if out := option("--json"):
            with open(out, "w") as file:
                json.dump({"asleep": ASLEEP, "clock": CLOCK, "offline": OFFLINE, "ms": samples}, file)
        browser.close()


main()
