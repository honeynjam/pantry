import { describe, expect, it, vi } from "vitest";
import { createUnsent, forgetUnsent, isSending } from "./unsent";

/** sessionStorage, as far as this uses it. */
function tab() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const entry = (id: string, value = `Text ${id}`) => ({ id, by: "ada", value });

describe("unsent", () => {
  it("keeps what was sent until it arrived", () => {
    const storage = tab();
    const store = createUnsent<string>("test", storage);
    store.sending(entry("1"));
    expect(store.read()).toEqual([{ ...entry("1"), state: "sending" }]);
    store.drop("1");
    expect(store.read()).toEqual([]);
    expect(storage.map.size).toBe(0);
  });

  it("says why one was refused, and leaves the others alone", () => {
    const store = createUnsent<string>("test", tab());
    store.sending(entry("1"));
    store.sending(entry("2"));
    store.refused("1", "Too long.");
    expect(store.read()).toEqual([
      { ...entry("1"), state: "refused", reason: "Too long." },
      { ...entry("2"), state: "sending" },
    ]);
    // Signed out meanwhile: the answer has nothing to bring back.
    store.clear();
    store.refused("2", "Too long.");
    expect(store.read()).toEqual([]);
  });

  it("survives a reload: what was on its way is cut off, a refusal keeps its reason", () => {
    const storage = tab();
    const before = createUnsent<string>("test", storage);
    before.sending(entry("1"));
    before.sending(entry("2"));
    before.refused("2", "Too long.");
    expect(createUnsent<string>("test", storage).read()).toEqual([
      { ...entry("1"), state: "cut-off" },
      { ...entry("2"), state: "refused", reason: "Too long." },
    ]);
  });

  it("works without storage, and with one that's full or broken", () => {
    const blocked = createUnsent<string>("test", undefined);
    blocked.sending(entry("1"));
    expect(blocked.read()).toHaveLength(1);

    const full = { ...tab(), setItem: () => void expect.fail("QuotaExceededError") };
    const store = createUnsent<string>("test", full);
    store.sending(entry("1"));
    expect(store.read()).toHaveLength(1);

    const broken = tab();
    broken.map.set("pantry-unsent:test", "{not json");
    expect(createUnsent<string>("test", broken).read()).toEqual([]);
  });

  it("tells who's listening, and hands out a new list on every change", () => {
    const store = createUnsent<string>("test", tab());
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    const before = store.read();
    store.sending(entry("1"));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.read()).not.toBe(before);
    stop();
    store.drop("1");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("knows whether anything is still on its way", () => {
    forgetUnsent();
    const store = createUnsent<string>("test", tab());
    expect(isSending()).toBe(false);
    store.sending(entry("1"));
    expect(isSending()).toBe(true);
    store.refused("1", "Too long.");
    expect(isSending()).toBe(false);
  });

  it("signing out drops everything", () => {
    const [one, two] = [tab(), tab()];
    const stores = [createUnsent<string>("one", one), createUnsent<string>("two", two)];
    for (const store of stores) store.sending(entry("1"));
    forgetUnsent();
    expect(stores.map((store) => store.read())).toEqual([[], []]);
    expect(one.map.size + two.map.size).toBe(0);
  });

  it("signing out also drops what a page that isn't loaded has kept", () => {
    const storage = {
      "pantry-unsent:answers": "[]",
      "something-else": "1",
      getItem: () => null,
      setItem: () => {},
      removeItem: vi.fn(),
    };
    forgetUnsent(storage);
    expect(storage.removeItem.mock.calls).toEqual([["pantry-unsent:answers"]]);
  });
});
