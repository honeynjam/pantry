// @vitest-environment happy-dom
import { api } from "@pantry/backend/api";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { id } from "./issues/optimistic.fixtures";
import { createLastVisit, type LastVisit } from "./last-visit";
import { dropGoneSpaces, useKeptIssue, useKeptList } from "./use-kept-query";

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
