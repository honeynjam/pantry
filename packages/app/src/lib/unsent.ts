import { brand } from "@pantry/backend/brand";
import { useMemo, useSyncExternalStore } from "react";

/**
 * What somebody sent and the server hasn't taken yet. What they typed it in is gone from the click on, so this is the
 * only copy: it's there to show again when the server refuses it, or when the page was reloaded before it answered.
 *
 * It's in sessionStorage, so it survives a reload but stays in this tab: another tab must not offer to send it again.
 * It belongs to the member who typed it, and signing out drops it (`useSignOut`).
 */
export type Unsent<T> = {
  id: string;
  by: string;
  value: T;
  /** `cut-off`: the page went away before the answer, so nobody knows whether it arrived. */
  state: "sending" | "refused" | "cut-off";
  /** What the server said. */
  reason?: string;
};

export type UnsentStore<T> = {
  /** It's on its way. */
  sending: (entry: Pick<Unsent<T>, "id" | "by" | "value">) => void;
  refused: (id: string, reason: string) => void;
  /** Puts one back that was dropped. */
  put: (entry: Unsent<T>) => void;
  /** It arrived, or it isn't wanted any more. */
  drop: (id: string) => void;
  clear: () => void;
  read: () => readonly Unsent<T>[];
  subscribe: (listener: () => void) => () => void;
};

type TabStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** This tab's storage, or undefined where it's blocked (even touching it can throw). */
function tabStorage(): TabStorage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** What every store's key starts with. */
const PREFIX = `${brand.name.toLowerCase()}-unsent:`;

const stores = new Set<Pick<UnsentStore<unknown>, "clear" | "read">>();

/** Whether something is still on its way. Loading a page in full would cut it off. */
export const isSending = () =>
  [...stores].some((store) => store.read().some((entry) => entry.state === "sending"));

/** Asks before the tab closes on something that's still on its way. Convex only does while it's connected. */
function warnBeforeLeaving(event: Event) {
  if (isSending()) event.preventDefault();
}
if (typeof window !== "undefined") window.addEventListener("beforeunload", warnBeforeLeaving);

/** Give it another `name` when the shape of `T` changes: a tab can reload into a newer release. */
export function createUnsent<T>(name: string, storage = tabStorage()): UnsentStore<T> {
  const key = PREFIX + name;
  const listeners = new Set<() => void>();
  let entries = saved();

  function saved(): readonly Unsent<T>[] {
    try {
      const rows: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
      if (!Array.isArray(rows)) return [];
      return (rows as Unsent<T>[]).map((row) =>
        row.state === "sending" ? { ...row, state: "cut-off" } : row,
      );
    } catch {
      return [];
    }
  }

  function set(next: readonly Unsent<T>[]) {
    entries = next;
    try {
      if (next.length > 0) storage?.setItem(key, JSON.stringify(next));
      else storage?.removeItem(key);
    } catch {
      // Full or blocked: it's still here until the page is reloaded.
    }
    for (const listener of listeners) listener();
  }

  /** In the place it had, else at the end: what was sent first comes back first. */
  const put = (entry: Unsent<T>) =>
    set(
      entries.some((row) => row.id === entry.id)
        ? entries.map((row) => (row.id === entry.id ? entry : row))
        : [...entries, entry],
    );

  const store: UnsentStore<T> = {
    sending: (entry) => put({ ...entry, state: "sending" }),
    refused(id, reason) {
      const entry = entries.find((row) => row.id === id);
      if (entry) put({ ...entry, state: "refused", reason });
    },
    put,
    drop: (id) => set(entries.filter((row) => row.id !== id)),
    clear: () => set([]),
    read: () => entries,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  stores.add(store);
  return store;
}

/** What this member sent under `id`, while it hasn't arrived. */
export const unsentValue = <T>(store: UnsentStore<T>, by: string, id: string): T | undefined =>
  store.read().find((entry) => entry.id === id && entry.by === by)?.value;

/** For signing out. */
export function forgetUnsent(storage = tabStorage()) {
  for (const store of stores) store.clear();
  // And what pages that aren't loaded right now have kept.
  for (const key of Object.keys(storage ?? {}))
    if (key.startsWith(PREFIX)) storage?.removeItem(key);
}

/** What came back to this member: refused, or cut off by a reload. The oldest first. */
export function useReturned<T>(store: UnsentStore<T>, by: string): readonly Unsent<T>[] {
  const entries = useSyncExternalStore(store.subscribe, store.read, store.read);
  return useMemo(
    () => entries.filter((entry) => entry.by === by && entry.state !== "sending"),
    [entries, by],
  );
}
