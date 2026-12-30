// @vitest-environment happy-dom
import { api } from "@pantry/backend/api";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { id, issue, me, statuses } from "./issues/optimistic.fixtures";
import { createLastVisit, type LastVisit } from "./last-visit";
import { listRow } from "@pantry/backend/rules";
import { dropGoneSpaces, dropIssue, useKeptIssue, useKeptList } from "./use-kept-query";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/**
 * Convex, as far as this needs it. As in the real client, the connection says a change is through before React
 * draws the result without it.
 */
const convex = vi.hoisted(() => ({
  results: new Map<unknown, unknown>(),
  inflight: 0,
  connection: new Set<(state: { inflightMutations: number }) => void>(),
  pages: new Set<() => void>(),
}));
const convexClient = vi.hoisted(() => ({
  connectionState: () => ({ inflightMutations: convex.inflight }),
  subscribeToConnectionState: (listener: (state: { inflightMutations: number }) => void) => {
    convex.connection.add(listener);
    return () => convex.connection.delete(listener);
  },
  watchQuery: (query: unknown) => ({ localQueryResult: () => convex.results.get(query) }),
}));
vi.mock("convex/react", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useConvex: () => convexClient,
    useQuery: (query: unknown) =>
      useSyncExternalStore(
        (listener) => {
          convex.pages.add(listener);
          return () => convex.pages.delete(listener);
        },
        () => convex.results.get(query),
      ),
  };
});
const device = vi.hoisted(() => ({ visit: null as unknown }));
vi.mock("./providers", () => ({ useLastVisit: () => device.visit }));

/** The real one makes a new reference each time it's asked. Here a query is always the same one. */
vi.mock("@pantry/backend/api", () => {
  const issues = { get: "issues.get", listBySpace: "issues.listBySpace", listMine: "listMine" };
  return {
    api: {
      issues,
      workspace: { current: "workspace.current" },
      inbox: { count: "count", waiting: "waiting", chefs: "chefs" },
      chefs: { list: "chefs.list" },
    },
  };
});

const space = id<"spaces">("s-1");
const DAY = 86_400_000;

describe("what a page opens with", () => {
  let root: Root;
  let map: Map<string, string>;
  let visit: LastVisit;
  let seen: unknown[];

  /** The app opened again on the same device. */
  const reopen = () => {
    visit = createLastVisit({
      server: "https://one.example",
      store: {
        get length() {
          return map.size;
        },
        key: (index) => [...map.keys()][index] ?? null,
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => void map.set(key, value),
        removeItem: (key) => void map.delete(key),
      },
      now: () => 0,
      later: (task) => task(),
    });
    device.visit = visit;
  };
  const show = (use: () => unknown) =>
    act(async () => {
      seen = [];
      const Page = () => {
        seen.push(use());
        return null;
      };
      root = createRoot(document.createElement("div"));
      root.render(createElement(Page));
    });
  const send = (query: unknown, result: unknown) =>
    act(async () => {
      convex.results.set(query, result);
      convex.pages.forEach((listener) => listener());
    });
  const kept = (name: string) => {
    reopen();
    return visit.read(name);
  };

  beforeEach(() => {
    map = new Map();
    convex.results.clear();
    convex.inflight = 0;
    reopen();
    visit.confirm({ id: "session-1", expiresAt: DAY });
  });
  afterEach(() => act(async () => root.unmount()));

  it("is the copy from the last visit, until the live one is there", async () => {
    visit.keep("issue:PAN-1", { title: "Old" });
    await show(() => useKeptIssue("pan-1"));
    expect(seen).toEqual([{ data: { title: "Old" }, live: false }]);
    await send(api.issues.get, { title: "New" });
    expect(seen.at(-1)).toEqual({ data: { title: "New" }, live: true });
    expect(kept("issue:PAN-1")).toEqual({ title: "New" });
  });

  it("is nothing on a first visit", async () => {
    await show(() => useKeptIssue("PAN-1"));
    expect(seen).toEqual([{ data: undefined, live: false }]);
  });

  it("never has a change the server refused", async () => {
    await show(() => useKeptIssue("PAN-1"));
    await send(api.issues.get, { title: "Confirmed" });
    convex.inflight = 1;
    await send(api.issues.get, { title: "Typed just now" });
    expect(seen.at(-1)).toEqual({ data: { title: "Typed just now" }, live: true });
    expect(kept("issue:PAN-1")).toEqual({ title: "Confirmed" });
    device.visit = visit;

    await act(async () => {
      convex.inflight = 0;
      convex.results.set(api.issues.get, { title: "Confirmed" });
      convex.connection.forEach((listener) => listener({ inflightMutations: 0 }));
      convex.pages.forEach((listener) => listener());
    });
    expect([...map.values()].join()).not.toContain("Typed just now");
    expect(kept("issue:PAN-1")).toEqual({ title: "Confirmed" });
  });

  it("goes when somebody changes the issue and leaves before the server has said so", async () => {
    await show(() => useKeptIssue("PAN-1"));
    await send(api.issues.get, { title: "Before" });
    convex.inflight = 1;
    await send(api.issues.get, { title: "After" });
    await act(async () => root.unmount());
    convex.results.clear();
    convex.inflight = 0;
    convex.connection.forEach((listener) => listener({ inflightMutations: 0 }));
    expect(kept("issue:PAN-1")).toBeUndefined();
    expect(convex.connection.size).toBe(0);
    await show(() => null);
  });

  it("is that change when something still has the issue by then", async () => {
    await show(() => useKeptList(space, false));
    await send(api.issues.listBySpace, ["Before"]);
    convex.inflight = 1;
    await send(api.issues.listBySpace, ["After"]);
    await act(async () => root.unmount());
    convex.inflight = 0;
    convex.connection.forEach((listener) => listener({ inflightMutations: 0 }));
    expect(kept("list:s-1")).toEqual(["After"]);
    await show(() => null);
  });

  describe("in a list that isn't live", () => {
    const spaceId = space;
    const mine = { spaceId, assigneeId: me._id };
    const [one, two, three] = [
      issue(1, "unstarted", 1, mine),
      issue(2, "unstarted", 2, mine),
      issue(3, "started", 1, mine),
    ];
    const keys = (name: string) =>
      (kept(name) as { key: string }[] | undefined)?.map((row) => row.key);
    beforeEach(() => {
      visit.keep("workspace", { statuses, me });
      visit.keep("list:s-1", [one, two, three].map(listRow));
      visit.keep("mine", [one, two, three].map(listRow));
    });

    it("has what was changed on the issue's own page", async () => {
      await show(() => useKeptIssue("PAN-1"));
      const now = issue(1, "started", 2, { ...mine, title: "New title", updatedAt: 200 });
      await send(api.issues.get, { issue: now });
      expect(keys("list:s-1")).toEqual(["PAN-2", "PAN-3", "PAN-1"]);
      expect((kept("list:s-1") as unknown[])[2]).toEqual(listRow(now));
      expect(keys("mine")).toEqual(["PAN-1", "PAN-2", "PAN-3"]);
      device.visit = visit;
      const done = issue(1, "done", 1, { ...mine, updatedAt: 300 });
      await act(async () => root.unmount());
      await show(() => useKeptIssue("PAN-1"));
      await send(api.issues.get, { issue: done });
      expect(keys("list:s-1")).toEqual(["PAN-2", "PAN-3", "PAN-1"]);
      expect(keys("mine")).toEqual(["PAN-2", "PAN-3"]);
    });

    it("keeps a newer row it has already", async () => {
      await show(() => useKeptIssue("PAN-1"));
      await send(api.issues.get, { issue: issue(1, "done", 1, { ...mine, updatedAt: 50 }) });
      expect(keys("list:s-1")).toEqual(["PAN-1", "PAN-2", "PAN-3"]);
    });

    it("has nothing left of an issue that was deleted, nor of its sub-issues", async () => {
      await show(() => null);
      const child = issue(4, "started", 2, { ...mine, parentId: one._id });
      visit.keep("list:s-1", [one, two, three, child].map(listRow));
      for (const key of ["PAN-1", "PAN-2", "PAN-4"]) visit.keep(`issue:${key}`, key);
      dropIssue(visit, one, []);
      expect(keys("list:s-1")).toEqual(["PAN-2", "PAN-3"]);
      expect(keys("mine")).toEqual(["PAN-2", "PAN-3"]);
      expect(["PAN-1", "PAN-2", "PAN-4"].filter((key) => visit.has(`issue:${key}`))).toEqual([
        "PAN-2",
      ]);
    });

    it("isn't on the page of its parent any more either", async () => {
      await show(() => null);
      const child = issue(4, "started", 2, { ...mine, parentId: two._id });
      visit.keep("issue:PAN-2", "with PAN-4");
      dropIssue(visit, child, [two]);
      expect(kept("issue:PAN-2")).toBeUndefined();
    });
  });

  it("goes when the issue is gone", async () => {
    visit.keep("issue:PAN-1", { title: "Old" });
    await show(() => useKeptIssue("PAN-1"));
    await send(api.issues.get, null);
    expect(seen.at(-1)).toEqual({ data: null, live: true });
    expect(kept("issue:PAN-1")).toBeUndefined();
  });

  it("is a space's list, but not with the older done issues", async () => {
    await show(() => useKeptList(space, true));
    await send(api.issues.listBySpace, ["everything"]);
    expect([...map.keys()].filter((key) => key.includes("list:"))).toEqual([]);
    await act(async () => root.unmount());
    await show(() => useKeptList(space, false));
    expect(kept("list:s-1")).toEqual(["everything"]);
  });

  it("is nothing from a space that's gone", async () => {
    await show(() => null);
    visit.keep("workspace", { spaces: 2 });
    visit.keep("list:s-1", ["PAN-1"]);
    visit.keep("list:s-2", ["OPS-1"]);
    visit.keep("issue:PAN-1", 1);
    visit.keep("issue:OPS-1", 1);
    dropGoneSpaces(visit, [{ _id: space, key: "PAN" }] as never);
    reopen();
    expect(
      ["workspace", "list:s-1", "list:s-2", "issue:PAN-1", "issue:OPS-1"].filter(visit.has),
    ).toEqual(["workspace", "list:s-1", "issue:PAN-1"]);
  });
});
