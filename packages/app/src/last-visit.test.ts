import { describe, expect, it, vi } from "vitest";
import { createLastVisit, MAX_KEPT_LENGTH } from "./last-visit";

/** localStorage, as far as the last visit uses it. */
function memoryStore() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const HOUR = 3_600_000;
const ada = { id: "session-ada", expiresAt: 10 * HOUR, email: "ada@example.test" };
const bob = { id: "session-bob", expiresAt: 10 * HOUR };

function open(
  store: ReturnType<typeof memoryStore> | undefined,
  options: { now?: number; version?: string; server?: string } = {},
) {
  return createLastVisit({
    server: options.server ?? "https://one.example",
    store,
    version: options.version ?? "1.0.0",
    now: () => options.now ?? 0,
    later: (task) => task(),
  });
}

/** A device where Ada was signed in and saw her issues. */
function adasDevice() {
  const store = memoryStore();
  const visit = open(store);
  visit.confirm(ada);
  visit.keep("issues", ["PAN-1"]);
  return { store, visit };
}

describe("last visit", () => {
  it("opens with what was kept", () => {
    const { store } = adasDevice();
    const next = open(store);
    expect(next.session()).toEqual(ada);
    expect(next.has("issues")).toBe(true);
    expect(next.read("issues")).toEqual(["PAN-1"]);
    expect(next.read("workspace")).toBeUndefined();
  });

  it("has nothing on a first visit, and keeps nothing without a session", () => {
    const store = memoryStore();
    const visit = open(store);
    visit.keep("issues", ["PAN-1"]);
    expect(visit.session()).toBeNull();
    expect(visit.has("issues")).toBe(false);
    expect(store.length).toBe(0);
  });

  it("leaves nothing on the device after signing out", () => {
    const { store, visit } = adasDevice();
    store.setItem("pantry-theme", "dark");
    visit.end();
    visit.keep("issues", ["PAN-2"]);
    expect(visit.has("issues")).toBe(false);
    expect(store.length).toBe(1);
    expect(store.getItem("pantry-theme")).toBe("dark");
  });

  it("drops the data when somebody else signs in", () => {
    const { store } = adasDevice();
    const next = open(store);
    next.confirm(bob);
    expect(next.has("issues")).toBe(false);
    expect(open(store).session()).toEqual(bob);
    expect(open(store).has("issues")).toBe(false);
  });

  it("doesn't let an open tab bring data back after another tab signed out", () => {
    const { store, visit: firstTab } = adasDevice();
    const secondTab = open(store);
    secondTab.end();
    firstTab.keep("issues", ["PAN-1", "PAN-2"]);
    expect(store.length).toBe(0);
  });

  it("doesn't open with an expired session, and removes what it left", () => {
    const { store } = adasDevice();
    const next = open(store, { now: 10 * HOUR });
    expect(next.session()).toBeNull();
    expect(next.has("issues")).toBe(false);
    expect(store.length).toBe(0);
  });

  it("doesn't show one server's data for another", () => {
    const { store } = adasDevice();
    expect(open(store, { server: "https://two.example" }).session()).toBeNull();
  });

  it("keeps the session but not the data across a release", () => {
    const { store } = adasDevice();
    const next = open(store, { version: "1.1.0" });
    expect(next.session()).toEqual(ada);
    expect(next.has("issues")).toBe(false);
  });

  it("can drop the data and keep the session", () => {
    const { store, visit } = adasDevice();
    visit.forget();
    expect(visit.has("issues")).toBe(false);
    expect(visit.session()).toEqual(ada);
    expect(open(store).has("issues")).toBe(false);
  });

  it("tells listeners when data arrives and goes, not on every change", () => {
    const visit = open(memoryStore());
    visit.confirm(ada);
    const listener = vi.fn();
    const stop = visit.subscribe(listener);
    visit.keep("issues", ["PAN-1"]);
    visit.keep("issues", ["PAN-2"]);
    expect(listener).toHaveBeenCalledTimes(1);
    visit.forget();
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    visit.keep("issues", ["PAN-3"]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("skips a result that is too big, along with its older copy", () => {
    const { store, visit } = adasDevice();
    visit.keep("issues", ["x".repeat(MAX_KEPT_LENGTH)]);
    expect(open(store).has("issues")).toBe(false);
  });

  it("works with blocked, full or damaged storage", () => {
    const blocked = open(undefined);
    blocked.confirm(ada);
    blocked.keep("issues", ["PAN-1"]);
    expect(blocked.read("issues")).toEqual(["PAN-1"]);

    const full = memoryStore();
    full.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    const visit = open(full);
    visit.confirm(ada);
    expect(() => visit.keep("issues", ["PAN-1"])).not.toThrow();

    const { store } = adasDevice();
    for (let index = 0; index < store.length; index++)
      store.setItem(store.key(index)!, "{not json");
    expect(open(store).session()).toBeNull();
  });
});
