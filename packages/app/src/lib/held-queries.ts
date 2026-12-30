import { api } from "@pantry/backend/api";
import type { ConvexReactClient } from "convex/react";
import type { FunctionArgs, FunctionReference } from "convex/server";

const QUERIES = {
  issue: api.issues.get,
  list: api.issues.listBySpace,
  waiting: api.inbox.waiting,
};
type Name = keyof typeof QUERIES;
type Args<N extends Name> = FunctionArgs<(typeof QUERIES)[N]>;

type Held = {
  stop: () => void;
  /** How many screens show it right now. With any, it stays. */
  shown: number;
  timer?: ReturnType<typeof setTimeout>;
};

/**
 * Queries that stay live a while with no screen on them, so the screen that asks next has them at once. Each one
 * is sent again on every change to what it reads, like a list on screen, so a shelf holds only a few (`most`, not
 * counting what's on screen) and not for long (`ms`).
 */
export function createShelf(
  convex: Pick<ConvexReactClient, "watchQuery">,
  { most, ms }: { most: number; ms: number },
) {
  /** The longest unused first. */
  const held = new Map<string, Held>();

  function drop(key: string) {
    const row = held.get(key);
    if (!row) return;
    held.delete(key);
    clearTimeout(row.timer);
    row.stop();
  }

  /** No screen needs it (any more): it goes when its time is up, or when newer ones take its place. */
  function setAside(key: string, row: Held) {
    clearTimeout(row.timer);
    row.timer = setTimeout(() => drop(key), ms);
    held.delete(key);
    held.set(key, row);
    const spare = [...held].filter(([, { shown }]) => shown === 0);
    for (const [old] of spare.slice(0, Math.max(0, spare.length - most))) drop(old);
  }

  function take<N extends Name>(name: N, args: Args<N>): [string, Held] {
    const key = `${name} ${JSON.stringify(args)}`;
    let row = held.get(key);
    if (!row) {
      const query: FunctionReference<"query"> = QUERIES[name];
      row = { stop: convex.watchQuery(query, args).onUpdate(() => {}), shown: 0 };
      held.set(key, row);
    }
    return [key, row];
  }

  return {
    /** For what a screen shows. Call what it returns when the screen goes: the query stays a while longer. */
    show<N extends Name>(name: N, args: Args<N>): () => void {
      const [key, row] = take(name, args);
      clearTimeout(row.timer);
      row.shown += 1;
      let left = false;
      return () => {
        if (left) return;
        left = true;
        row.shown -= 1;
        if (row.shown === 0 && held.get(key) === row) setAside(key, row);
      };
    },
    /** For what a screen will probably ask for soon. */
    fetch<N extends Name>(name: N, args: Args<N>) {
      const [key, row] = take(name, args);
      if (row.shown === 0) setAside(key, row);
    },
    stop() {
      for (const key of [...held.keys()]) drop(key);
    },
  };
}

export type HeldQueries = ReturnType<typeof createHeldQueries>;

/** What the app holds. It's all the signed-in person's: `EntryGate` stops it the moment their session is gone. */
export function createHeldQueries(convex: Pick<ConvexReactClient, "watchQuery">) {
  const shelves = {
    /** The lists left last, so going back to one is instant. */
    lists: createShelf(convex, { most: 2, ms: 5 * 60_000 }),
    /** What the pointer or the keyboard is on (shell/fetch-ahead.ts). */
    nextIssues: createShelf(convex, { most: 3, ms: 30_000 }),
    nextPages: createShelf(convex, { most: 1, ms: 30_000 }),
  };
  return {
    ...shelves,
    stop: () => Object.values(shelves).forEach((shelf) => shelf.stop()),
  };
}
