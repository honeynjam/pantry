import { api } from "@pantry/backend/api";
import type { Id } from "@pantry/backend/dataModel";
import { ConvexReactClient } from "convex/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { optimisticUpdate } from "../issues/optimistic";
import type { ListIssue } from "../issues/lookups";
import { createHeldQueries, createShelf } from "./held-queries";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const issue = (key: string) => ({ key });

/** A client that only counts who's subscribed to what. */
function fakeClient() {
  const live: string[] = [];
  const client = {
    watchQuery: (_query: unknown, args: { key: string }) => ({
      onUpdate: () => {
        live.push(args.key);
        return () => void live.splice(live.indexOf(args.key), 1);
      },
    }),
  } as unknown as Pick<ConvexReactClient, "watchQuery">;
  return { client, live };
}

describe("createShelf", () => {
  it("keeps what a screen showed for a while after it's gone", () => {
    const { client, live } = fakeClient();
    const shelf = createShelf(client, { most: 2, ms: 1000 });
    const leave = shelf.show("issue", issue("A"));
    vi.advanceTimersByTime(5000);
    expect(live).toEqual(["A"]);
    leave();
    vi.advanceTimersByTime(999);
    expect(live).toEqual(["A"]);
    vi.advanceTimersByTime(1);
    expect(live).toEqual([]);
  });

  it("asks once when the screen comes back in time, and starts counting again when it leaves", () => {
    const { client, live } = fakeClient();
    const shelf = createShelf(client, { most: 2, ms: 1000 });
    shelf.show("issue", issue("A"))();
    vi.advanceTimersByTime(900);
    const leave = shelf.show("issue", issue("A"));
    vi.advanceTimersByTime(900);
    expect(live).toEqual(["A"]);
    leave();
    leave();
    vi.advanceTimersByTime(999);
    expect(live).toEqual(["A"]);
    vi.advanceTimersByTime(1);
    expect(live).toEqual([]);
  });

  it("holds only the last few, and doesn't count what's on screen", () => {
    const { client, live } = fakeClient();
    const shelf = createShelf(client, { most: 2, ms: 1000 });
    shelf.show("issue", issue("on screen"));
    for (const key of ["A", "B", "C"]) shelf.fetch("issue", issue(key));
    expect(live).toEqual(["on screen", "B", "C"]);
    // Asked for again: it's the newest now, so the other one goes.
    shelf.fetch("issue", issue("B"));
    shelf.fetch("issue", issue("D"));
    expect(live).toEqual(["on screen", "B", "D"]);
  });

  it("doesn't drop what a second screen still shows", () => {
    const { client, live } = fakeClient();
    const shelf = createShelf(client, { most: 2, ms: 1000 });
    const leaveOne = shelf.show("issue", issue("A"));
    const leaveOther = shelf.show("issue", issue("A"));
    leaveOne();
    shelf.fetch("issue", issue("A"));
    vi.advanceTimersByTime(5000);
    expect(live).toEqual(["A"]);
    leaveOther();
    vi.advanceTimersByTime(1000);
    expect(live).toEqual([]);
  });

  it("lets go of everything at once, and a screen that leaves later brings nothing back", () => {
    const { client, live } = fakeClient();
    const shelf = createShelf(client, { most: 2, ms: 1000 });
    const leave = shelf.show("issue", issue("A"));
    shelf.fetch("issue", issue("B"));
    shelf.stop();
    expect(live).toEqual([]);
    leave();
    vi.advanceTimersByTime(5000);
    expect(live).toEqual([]);
  });
});

describe("createHeldQueries", () => {
  it("changes a list nobody is looking at the moment an issue in it is edited", () => {
    // A socket that never opens: whatever changes here is the client's own doing.
    class NoSocket {
      close() {}
    }
    const convex = new ConvexReactClient("https://example.convex.cloud", {
      webSocketConstructor: NoSocket as unknown as typeof WebSocket,
      unsavedChangesWarning: false,
    });
    const held = createHeldQueries(convex);
    const args = { spaceId: "space" as Id<"spaces">, includeDone: false };
    const row = { _id: "issue" as Id<"issues">, key: "PAN-1", title: "Before" } as ListIssue;
    const seen = () => convex.watchQuery(api.issues.listBySpace, args).localQueryResult();

    held.lists.show("list", args)();
    // Stands in for the server's answer.
    void convex.mutation(
      api.issues.update,
      { issueId: row._id },
      {
        optimisticUpdate: (store) => store.setQuery(api.issues.listBySpace, args, [row]),
      },
    );
    expect(seen()?.[0]?.title).toBe("Before");
    void convex.mutation(
      api.issues.update,
      { issueId: row._id, title: "After" },
      { optimisticUpdate },
    );
    expect(seen()?.[0]?.title).toBe("After");
    held.stop();
  });
});
