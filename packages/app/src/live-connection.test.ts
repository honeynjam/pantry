// @vitest-environment happy-dom
import { useConvexAuth } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PantryAuthClient } from "./auth-client";
import { ConvexBetterAuth } from "./convex-auth";
import { createLastVisit } from "./last-visit";
import { createLiveConvex, SILENT_MS } from "./live-connection";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

type Message = { type: string; [key: string]: unknown };

/** Convex's side of the connection, as far as opening one goes. Says nothing once it's `dead`. */
class Server extends EventTarget {
  static all: Server[] = [];
  static refuses: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  got: Message[] = [];
  dead = false;
  private identity = 0;
  private querySet = 0;
  private skew = 0;
  constructor(readonly url: string) {
    super();
    Server.all.push(this);
    setTimeout(() => this.dispatchEvent(new Event("open")), 10);
  }
  say(message: Message) {
    if (this.dead) return;
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(message) }));
  }
  send(data: string) {
    const message = JSON.parse(data) as Message;
    this.got.push(message);
    if (message.type === "Connect") this.skew = (message.clientTs as number) - Date.now();
    const from = { identity: this.identity, querySet: this.querySet };
    if (message.type === "Authenticate") {
      if (Server.refuses.includes(message.value as string)) {
        const refusal = { type: "AuthError", error: "expired", baseVersion: this.identity };
        setTimeout(() => this.say({ ...refusal, authUpdateAttempted: true }), 10);
        return;
      }
      this.identity += 1;
    }
    if (message.type === "ModifyQuerySet") this.querySet = message.newVersion as number;
    if (message.type !== "Authenticate" && message.type !== "ModifyQuerySet") return;
    const ts = "AAAAAAAAAAA=";
    const to = { identity: this.identity, querySet: this.querySet };
    const answer = {
      type: "Transition",
      startVersion: { ...from, ts },
      endVersion: { ...to, ts },
      modifications: [],
      clientClockSkew: this.skew,
      serverTs: 0,
    };
    setTimeout(() => this.say(answer), 10);
  }
  close() {
    if (this.dead) return;
    setTimeout(() => this.dispatchEvent(new CloseEvent("close", { code: 1000 })), 10);
  }
  sent = (type: string) => this.got.filter((message) => message.type === type);
}

const START = Date.UTC(2026, 0, 5);
const token = (name: string, minute = 0) => {
  const iat = START / 1000 + minute * 60;
  return `${btoa(name)}.${btoa(JSON.stringify({ iat, exp: iat + 900 }))}.x`;
};
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** The computer sleeps: the clock goes on and no timer does. */
const sleep = (ms: number) => vi.setSystemTime(Date.now() + ms);
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

let stop = () => {};
beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.spyOn(console, "log").mockImplementation(() => {});
  Server.all = [];
  Server.refuses = [];
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Signed in, with the connection up. */
async function open(renewToken = vi.fn(async () => true)) {
  let current = token("first");
  const fetchToken = vi.fn(async () => current);
  const live = createLiveConvex(
    "https://example.convex.cloud",
    {},
    Server as unknown as typeof WebSocket,
  );
  const states: boolean[] = [];
  live.convex.setAuth(fetchToken, (isAuthenticated) => states.push(isAuthenticated));
  live.convex.watchQuery(makeFunctionReference<"query">("issues:listMine"), {}).onUpdate(() => {});
  stop = live.watch(renewToken);
  await wait(200);
  expect(live.convex.connectionState().isWebSocketConnected).toBe(true);
  return { live, fetchToken, renewToken, states, use: (next: string) => (current = next) };
}

describe("the live connection", () => {
  it("signs in once per open: Convex's setting for that still works", async () => {
    const { fetchToken, states } = await open();
    await wait(5000);
    expect(fetchToken).toHaveBeenCalledTimes(1);
    expect(Server.all).toHaveLength(1);
    expect(Server.all[0]!.sent("Authenticate")).toHaveLength(1);
    expect(states).toEqual([true]);
  });

  it("gets another token before the first runs out", async () => {
    const { fetchToken, use } = await open();
    use(token("second", 14));
    for (let s = 0; s < 890; s += 10) {
      await wait(10_000);
      Server.all[0]!.say({ type: "Ping" });
    }
    await wait(1000);
    expect(fetchToken).toHaveBeenCalledTimes(2);
    expect(Server.all).toHaveLength(1);
  });

  it("connects again at once after a sleep", async () => {
    const { states } = await open();
    Server.all[0]!.dead = true;
    sleep(120_000);
    comeBack();
    await wait(50);
    expect(Server.all).toHaveLength(2);
    expect(Server.all[1]!.got.map(({ type }) => type).slice(0, 3)).toEqual([
      "Connect",
      "Authenticate",
      "ModifyQuerySet",
    ]);
    // Nobody is signed out for it, not even for a moment.
    expect(states).not.toContain(false);
    await wait(30_000);
    expect(Server.all).toHaveLength(2);
  });

  it("would show old data for a minute without it", async () => {
    await open();
    stop();
    Server.all[0]!.dead = true;
    sleep(120_000);
    comeBack();
    await wait(55_000);
    expect(Server.all).toHaveLength(1);
  });

  it("gets a new token first when the old one has run out", async () => {
    let renewed = () => {};
    const renewToken = vi.fn(
      () => new Promise<boolean>((resolve) => (renewed = () => resolve(true))),
    );
    const { use } = await open(renewToken);
    Server.all[0]!.dead = true;
    Server.refuses = [token("first")];
    sleep(20 * 60_000);
    comeBack();
    await wait(100);
    expect(Server.all).toHaveLength(1);
    use(token("second", 14));
    renewed();
    await wait(50);
    expect(Server.all).toHaveLength(2);
    expect(Server.all[1]!.sent("Authenticate")).toMatchObject([{ value: token("second", 14) }]);
  });

  it("goes Convex's own way when no token can be had", async () => {
    const { use, states } = await open(vi.fn(async () => false));
    Server.all[0]!.dead = true;
    Server.refuses = [token("first")];
    use(token("second", 14));
    sleep(20 * 60_000);
    comeBack();
    await wait(200);
    expect(Server.all).toHaveLength(3);
    expect(Server.all[2]!.sent("Authenticate")).toMatchObject([{ value: token("second", 14) }]);
    expect(states).not.toContain(false);
  });

  it("leaves a connection alone that said something lately", async () => {
    const { renewToken } = await open();
    for (let i = 0; i < 10; i++) {
      await wait(15_000);
      Server.all[0]!.say({ type: "Ping" });
      comeBack();
      window.dispatchEvent(new Event("focus"));
    }
    await wait(14_000);
    expect(Server.all).toHaveLength(1);
    expect(renewToken).not.toHaveBeenCalled();
  });

  it("doesn't give up on one big answer over a slow line", async () => {
    await open();
    // Nothing gets through until all of it is here, not even a ping.
    await wait(30_000);
    comeBack();
    window.dispatchEvent(new Event("focus"));
    await wait(25_000);
    expect(Server.all).toHaveLength(1);
    Server.all[0]!.say({ type: "Ping" });
    await wait(SILENT_MS - 1000);
    comeBack();
    await wait(500);
    expect(Server.all).toHaveLength(1);
  });

  it("keeps a token that's still good after a sleep, until it runs out", async () => {
    const { fetchToken, use } = await open();
    Server.all[0]!.dead = true;
    sleep(10 * 60_000);
    comeBack();
    await wait(100);
    expect(Server.all[1]!.sent("Authenticate")).toMatchObject([{ value: token("first") }]);
    fetchToken.mockClear();
    use(token("second", 14));
    const ping = setInterval(() => Server.all[1]!.say({ type: "Ping" }), 15_000);
    await wait(4 * 60_000);
    expect(fetchToken).not.toHaveBeenCalled();
    await wait(60_000);
    expect(fetchToken).toHaveBeenCalledTimes(1);
    clearInterval(ping);
  });

  it("doesn't trust what was open before the network went away", async () => {
    await open();
    Server.all[0]!.dead = true;
    window.dispatchEvent(new Event("offline"));
    await wait(1000);
    window.dispatchEvent(new Event("online"));
    await wait(50);
    expect(Server.all).toHaveLength(2);
  });

  it("waits for the network", async () => {
    await open();
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    Server.all[0]!.dead = true;
    sleep(120_000);
    comeBack();
    await wait(3000);
    expect(Server.all).toHaveLength(1);
    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await wait(50);
    expect(Server.all).toHaveLength(2);
  });

  it("doesn't wait for Convex's next try", async () => {
    await open();
    const first = Server.all[0]!;
    first.dispatchEvent(new CloseEvent("close", { code: 1006 }));
    comeBack();
    await wait(50);
    expect(Server.all).toHaveLength(2);
    expect(Server.all[1]!.sent("Connect")).toHaveLength(1);
  });

  it("stays out of it while Convex replaces a refused token", async () => {
    let answer = (_token: string) => {};
    const live = createLiveConvex(
      "https://example.convex.cloud",
      {},
      Server as unknown as typeof WebSocket,
    );
    const fetchToken = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce(token("first"))
      .mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
      .mockResolvedValue(token("wrong"));
    live.convex.setAuth(fetchToken);
    stop = live.watch(async () => true);
    await wait(200);
    Server.all[0]!.say({
      type: "AuthError",
      error: "expired",
      baseVersion: 1,
      authUpdateAttempted: false,
    });
    await wait(50);
    comeBack();
    await wait(50);
    answer(token("second", 14));
    await wait(100);
    expect(Server.all).toHaveLength(2);
    expect(Server.all[1]!.sent("Authenticate")).toMatchObject([{ value: token("second", 14) }]);
  });
});

describe("signing in through an outage", () => {
  it("isn't signed out and in again once it's back", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const live = createLiveConvex(
      "https://example.convex.cloud",
      {},
      Server as unknown as typeof WebSocket,
    );
    let away = false;
    const askForToken = vi.fn(async () => {
      if (away) throw new Error("away");
      return { data: { token: token(`at ${Date.now()}`, (Date.now() - START) / 60_000) } };
    });
    const session = {
      data: { session: { id: "s", expiresAt: new Date(START + 1e9) }, user: { email: "a@b.c" } },
      isPending: false,
      isRefetching: false,
      error: null,
      refetch: vi.fn(),
    };
    const authClient = {
      useSession: () => session,
      convex: { token: askForToken },
    } as unknown as PantryAuthClient;
    const lastVisit = createLastVisit({
      server: "https://example.convex.cloud",
      store: undefined,
      later: (task) => task(),
    });
    const seen: string[] = [];
    function Page() {
      const { isLoading, isAuthenticated } = useConvexAuth();
      const now = isLoading ? "loading" : isAuthenticated ? "in" : "out";
      if (seen.at(-1) !== now) seen.push(now);
      return null;
    }
    const root = createRoot(document.createElement("div"));
    // In small steps: React only draws between them, and what it draws starts the next try.
    const later = async (ms: number) => {
      for (let done = 0; done < ms; done += 100) await act(() => wait(100));
    };
    const page = { live, authClient, lastVisit, children: createElement(Page) };
    await act(async () => root.render(createElement(ConvexBetterAuth, page)));
    await later(200);
    expect(seen).toEqual(["loading", "in"]);

    // The next token is due while the network is away, without the browser noticing.
    const ping = setInterval(() => Server.all.at(-1)!.say({ type: "Ping" }), 15_000);
    away = true;
    await later(15 * 60_000 - 1000);
    expect(seen.at(-1)).not.toBe("in");
    away = false;
    Server.all.at(-1)!.dead = true;
    sleep(SILENT_MS);
    comeBack();
    await later(300);
    expect(seen.at(-1)).toBe("in");
    const upTo = seen.length;
    await later(2 * 60_000);
    expect(seen.slice(upTo)).toEqual([]);

    clearInterval(ping);
    await act(async () => root.unmount());
  });
});
