import { describe, expect, it, vi } from "vitest";
import {
  createLastVisit,
  KEPT_FOR_MS,
  MAX_KEPT_LENGTH,
  MAX_TOTAL_LENGTH,
  type StoreListener,
} from "./last-visit";

/** localStorage, as far as the last visit uses it, with what the browser tells the other tabs. */
function memoryStore() {
  const map = new Map<string, string>();
  const tabs = new Set<StoreListener>();
  const store = {
    get length() {
      return map.size;
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
  /** The store as one tab has it: what it writes, the others hear of. */
  const tab = () => {
    let own: StoreListener | undefined;
    const tell = (key: string, value: string | null) =>
      tabs.forEach((listener) => listener !== own && listener(key, value));
    return {
      elsewhere(listener: StoreListener) {
        own = listener;
        tabs.add(listener);
      },
      store: {
        ...store,
        get length() {
          return map.size;
        },
        setItem(key: string, value: string) {
          store.setItem(key, value);
          tell(key, value);
        },
        removeItem(key: string) {
          if (!map.has(key)) return;
          store.removeItem(key);
          tell(key, null);
        },
      },
    };
  };
  /** Everything on the device that starts with this app's prefix. */
  const text = () => [...map.values()].join("\n");
  return Object.assign(store, { tab, text });
}
type MemoryStore = ReturnType<typeof memoryStore>;

const HOUR = 3_600_000;
const ada = { id: "session-ada", expiresAt: 1000 * HOUR, email: "ada@example.test" };
const bob = { id: "session-bob", expiresAt: 1000 * HOUR };

function open(
  store: MemoryStore | undefined,
  options: { now?: () => number; shape?: number; server?: string } = {},
) {
  return createLastVisit({
    server: options.server ?? "https://one.example",
    ...(store ? store.tab() : { store: undefined }),
    shape: options.shape ?? 1,
    now: options.now ?? (() => 0),
    later: (task) => task(),
  });
}

/** A device where Ada was signed in and saw her issues. */
function adasDevice() {
  const store = memoryStore();
  const visit = open(store);
  visit.confirm(ada);
  visit.keep("mine", ["PAN-1"]);
  return { store, visit };
}

describe("last visit", () => {
  it("opens with what was kept", () => {
    const { store } = adasDevice();
    const next = open(store);
    expect(next.session()).toEqual(ada);
    expect(next.has("mine")).toBe(true);
    expect(next.read("mine")).toEqual(["PAN-1"]);
    expect(next.read("workspace")).toBeUndefined();
  });

  it("has nothing on a first visit, and keeps nothing without a session", () => {
    const store = memoryStore();
    const visit = open(store);
    visit.keep("mine", ["PAN-1"]);
    expect(visit.session()).toBeNull();
    expect(visit.has("mine")).toBe(false);
    expect(store.length).toBe(0);
  });

  it("drops the data when somebody else signs in", () => {
    const { store } = adasDevice();
    const next = open(store);
    next.confirm(bob);
    expect(next.has("mine")).toBe(false);
    expect(open(store).session()).toEqual(bob);
    expect(open(store).has("mine")).toBe(false);
  });

  it("doesn't open with an expired session, and removes what it left", () => {
    const { store } = adasDevice();
    const next = open(store, { now: () => 1000 * HOUR });
    expect(next.session()).toBeNull();
    expect(next.has("mine")).toBe(false);
    expect(store.length).toBe(0);
  });

  it("doesn't show one server's data for another", () => {
    const { store } = adasDevice();
    expect(open(store, { server: "https://two.example" }).session()).toBeNull();
  });

  it("keeps the data across a release, unless its shape changed", () => {
    const { store } = adasDevice();
    expect(open(store).has("mine")).toBe(true);
    const next = open(store, { shape: 2 });
    expect(next.session()).toEqual(ada);
    expect(next.has("mine")).toBe(false);
    expect(store.text()).not.toContain("PAN-1");
  });

  it("can drop the data and keep the session", () => {
    const { store, visit } = adasDevice();
    visit.forget();
    expect(visit.has("mine")).toBe(false);
    expect(visit.session()).toEqual(ada);
    expect(open(store).has("mine")).toBe(false);
  });

  it("tells listeners when data arrives and goes, not on every change", () => {
    const visit = open(memoryStore());
    visit.confirm(ada);
    const listener = vi.fn();
    const stop = visit.subscribe(listener);
    visit.keep("mine", ["PAN-1"]);
    visit.keep("mine", ["PAN-2"]);
    expect(listener).toHaveBeenCalledTimes(1);
    visit.forget();
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    visit.keep("mine", ["PAN-3"]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("works with blocked, full or damaged storage", () => {
    const blocked = open(undefined);
    blocked.confirm(ada);
    blocked.keep("mine", ["PAN-1"]);
    expect(blocked.read("mine")).toEqual(["PAN-1"]);

    const full = memoryStore();
    const visit = createLastVisit({
      server: "https://one.example",
      store: {
        ...full,
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      },
      later: (task) => task(),
    });
    visit.confirm(ada);
    expect(() => visit.keep("mine", ["PAN-1"])).not.toThrow();

    const { store } = adasDevice();
    for (let index = 0; index < store.length; index++)
      store.setItem(store.key(index)!, "{not json");
    expect(open(store).session()).toBeNull();
  });
});

describe("the lists and issues it keeps", () => {
  /** Ada's device, with a clock. */
  function device() {
    const store = memoryStore();
    let time = 0;
    const now = () => time;
    const visit = open(store, { now });
    visit.confirm(ada);
    return {
      store,
      visit,
      /** One was opened, an hour after the last. */
      opened(name: string, value: unknown = name) {
        time += HOUR;
        visit.keep(name, value);
      },
      wait: (ms: number) => (time += ms),
      reload: () => open(store, { now }),
    };
  }
  const names = (kind: string, count: number) =>
    Array.from({ length: count }, (_, index) => `${kind}:${index + 1}`);

  it("are the last 5 lists and 10 issues opened, next to everything else", () => {
    const { visit, opened, reload } = device();
    opened("workspace");
    for (const name of [...names("list", 6), ...names("issue", 12)]) opened(name);
    for (const kept of [visit, reload()]) {
      const there = (list: string[]) => list.filter((name) => kept.has(name));
      expect(there(names("list", 6))).toEqual(names("list", 6).slice(1));
      expect(there(names("issue", 12))).toEqual(names("issue", 12).slice(2));
      expect(kept.has("workspace")).toBe(true);
    }
  });

  it("stay when they're opened again", () => {
    const { opened, reload } = device();
    for (const name of names("list", 5)) opened(name);
    opened("list:1", "again");
    opened("list:6");
    expect(reload().read("list:1")).toBe("again");
    expect(reload().has("list:2")).toBe(false);
  });

  it("make room for each other, the longest unopened first, and never for more than fits", () => {
    const { store, opened, reload } = device();
    const third = "x".repeat(Math.floor(MAX_TOTAL_LENGTH / 3) - 200);
    opened("workspace", third);
    opened("issue:1", third);
    opened("list:1", third);
    opened("issue:2", third);
    const kept = reload();
    expect(["workspace", "issue:1", "list:1", "issue:2"].filter(kept.has)).toEqual([
      "workspace",
      "list:1",
      "issue:2",
    ]);
    expect(store.text().length).toBeLessThanOrEqual(MAX_TOTAL_LENGTH + 500);
  });

  it("aren't kept when one alone is too big, and neither is the copy from before", () => {
    const { opened, reload } = device();
    opened("list:1", "small");
    opened("list:1", "x".repeat(MAX_KEPT_LENGTH));
    expect(reload().has("list:1")).toBe(false);
  });

  it("are deleted after 7 days, not shown, also in a tab that stays open", () => {
    const { store, visit, opened, wait, reload } = device();
    opened("issue:1", "old text");
    wait(KEPT_FOR_MS - HOUR);
    opened("issue:2", "new text");
    wait(HOUR);
    expect(visit.has("issue:1")).toBe(false);
    // Opening the app is enough: nobody has to look at the issue.
    const next = reload();
    expect(store.text()).not.toContain("old text");
    expect(next.has("issue:1")).toBe(false);
    expect(next.read("issue:2")).toBe("new text");
  });

  it("go one by one: deleted, damaged, or from a space that's gone", () => {
    const { store, visit, opened, reload } = device();
    for (const name of names("issue", 3)) opened(name);
    visit.drop("issue:1");
    expect(visit.has("issue:1")).toBe(false);
    visit.dropUnless((name) => name !== "issue:2");
    const key = Array.from({ length: store.length }, (_, index) => store.key(index)!).find((row) =>
      row.endsWith("issue:3"),
    )!;
    store.setItem(key, store.getItem(key)!.slice(0, -3));
    const next = reload();
    expect(names("issue", 3).filter(next.has)).toEqual([]);
    expect(store.text()).not.toContain("issue:");
  });
});

describe("signing out", () => {
  it("leaves nothing on the device once the server knows", () => {
    const { store, visit } = adasDevice();
    store.setItem("pantry-theme", "dark");
    visit.keep("issue:PAN-1", "text");
    visit.signOut();
    expect(visit.session()).toBeNull();
    expect(visit.has("mine")).toBe(false);
    visit.end();
    expect(visit.signedOut()).toEqual([]);
    expect(store.length).toBe(1);
    expect(store.getItem("pantry-theme")).toBe("dark");
  });

  it("empties the other open tabs, and none of them brings anything back", () => {
    const { store, visit: firstTab } = adasDevice();
    const secondTab = open(store);
    expect(secondTab.read("mine")).toEqual(["PAN-1"]);
    const told = vi.fn();
    secondTab.subscribe(told);
    firstTab.signOut();
    expect(told).toHaveBeenCalled();
    expect(secondTab.signedOut()).toEqual([ada.id]);
    expect(secondTab.session()).toBeNull();
    expect(secondTab.has("mine")).toBe(false);
    secondTab.keep("mine", ["PAN-1", "PAN-2"]);
    expect(store.text()).not.toContain("PAN-1");
  });

  it("counts when the server never heard of it, also after a reload, until somebody signs in", () => {
    const { store, visit } = adasDevice();
    visit.signOut();
    for (const tab of [visit, open(store)]) {
      expect(tab.signedOut()).toEqual([ada.id]);
      // The server still says it's Ada.
      tab.confirm(ada);
      tab.keep("mine", ["PAN-1"]);
      expect(tab.session()).toBeNull();
      expect(tab.has("mine")).toBe(false);
    }
    expect(store.text()).not.toContain("PAN-1");

    const again = { ...ada, id: "session-ada-2" };
    const tab = open(store);
    tab.confirm(again);
    tab.keep("mine", ["PAN-3"]);
    expect(tab.signedOut()).toEqual([]);
    expect(open(store).session()).toEqual(again);
    expect(open(store).read("mine")).toEqual(["PAN-3"]);
  });

  it("ends the session on screen and the one another tab started since", () => {
    const { store, visit: ada1 } = adasDevice();
    const bobs = open(store);
    bobs.confirm(bob);
    expect(ada1.session()).toBeNull();
    expect(ada1.startedElsewhere()).toBe(bob.id);
    // Her page is still on screen: the server hasn't told this tab yet.
    ada1.signOut();
    expect(ada1.signedOut()).toEqual([ada.id, bob.id]);
    expect(bobs.signedOut()).toEqual([ada.id, bob.id]);
    expect(open(store).session()).toBeNull();
  });

  it("isn't undone by a tab that hasn't heard of it", () => {
    const { store, visit } = adasDevice();
    // It slept through the sign-out: what it's told about comes later.
    const asleep = createLastVisit({
      server: "https://one.example",
      store,
      shape: 1,
      now: () => 0,
      later: (task) => task(),
    });
    visit.signOut();
    asleep.confirm(ada);
    expect(asleep.session()).toBeNull();
    expect(asleep.has("mine")).toBe(false);
    expect(asleep.signedOut()).toEqual([ada.id]);
    expect(open(store).session()).toBeNull();
  });

  it("reaches a tab that had no session of its own any more", () => {
    const { store, visit } = adasDevice();
    const bobs = open(store);
    bobs.confirm(bob);
    const told = vi.fn();
    visit.subscribe(told);
    bobs.signOut();
    expect(told).toHaveBeenCalled();
    // Ada's page is still on screen here. Whoever signs out, does so in every tab.
    expect(visit.signedOut()).toEqual([bob.id, ada.id]);
  });

  it("is over in every tab once somebody signs in again, and what they keep stays", () => {
    const { store, visit } = adasDevice();
    const secondTab = open(store);
    visit.signOut();
    visit.confirm(bob);
    visit.keep("mine", ["OPS-1"]);
    expect(secondTab.startedElsewhere()).toBe(bob.id);
    // Ada's session is still over there, until the server says it's Bob now.
    expect(secondTab.signedOut()).toEqual([ada.id]);
    secondTab.confirm(bob);
    expect(secondTab.startedElsewhere()).toBeNull();
    expect(secondTab.signedOut()).toEqual([]);
    expect(open(store).read("mine")).toEqual(["OPS-1"]);
  });

  it("isn't what clearing the browser's storage or an expired session means", () => {
    const { store, visit } = adasDevice();
    const secondTab = open(store);
    secondTab.end();
    expect(visit.signedOut()).toEqual([]);
    expect(visit.has("mine")).toBe(false);
    visit.keep("mine", ["PAN-1"]);
    expect(store.length).toBe(0);
  });
});
