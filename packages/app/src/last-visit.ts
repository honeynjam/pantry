import { brand } from "@pantry/backend/brand";
import { SERVER_VERSION } from "@pantry/backend/version";
import { whenIdle } from "./lib/when-idle";

/**
 * What the app showed last on this device, so opening it again starts from there instead of a loading
 * screen; the live data replaces it a moment later. It holds the signed-in session's id (never its
 * token) and the few queries the shell and Home are made of.
 *
 * It must never show one person's data to another, so everything here belongs to one session: signing
 * out, another session or an expired one empties it, and a tab that is still open can't write to it
 * after another tab signed out.
 */
export type LastVisit = {
  /** The last session on this device that can still be valid. The server has the last word. */
  session: () => VisitSession | null;
  /** The server confirmed this session. Another session's data goes. */
  confirm: (session: VisitSession) => void;
  /** Nobody is signed in any more: drop everything. */
  end: () => void;
  /** Drop the kept data but not the session (it's unusable, or this account has no access). */
  forget: () => void;
  has: (query: string) => boolean;
  read: (query: string) => unknown;
  keep: (query: string, value: unknown) => void;
  /** Told when kept data goes away or first arrives. */
  subscribe: (listener: () => void) => () => void;
};

export type VisitSession = { id: string; expiresAt: number; email?: string };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const PREFIX = `${brand.name.toLowerCase()}-last-visit:`;
const SESSION_KEY = `${PREFIX}session`;
const queryKey = (query: string) => `${PREFIX}query:${query}`;

/** Browsers allow about 5 MB per site. One huge query isn't worth it; that page then loads as usual. */
export const MAX_KEPT_LENGTH = 1_000_000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function createLastVisit({
  server,
  store,
  version = SERVER_VERSION,
  now = Date.now,
  later = whenIdle,
}: {
  /** The Convex deployment: data from one server is never shown for another. */
  server: string;
  /** Where to keep it. Undefined (storage blocked): nothing is kept, everything else works. */
  store: Store | undefined;
  /** Kept data is only read by the version that wrote it: a release may change its shape. */
  version?: string;
  now?: () => number;
  later?: (task: () => void) => void;
}): LastVisit {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  function parse(key: string): Record<string, unknown> | null {
    try {
      const value: unknown = JSON.parse(store?.getItem(key) ?? "null");
      return isObject(value) ? value : null;
    } catch {
      return null;
    }
  }

  function write(key: string, value: unknown) {
    try {
      const text = JSON.stringify(value);
      if (text.length <= MAX_KEPT_LENGTH) store?.setItem(key, text);
      else store?.removeItem(key);
    } catch {
      // Full or blocked: an older copy would be out of date, so keep none.
      remove(key);
    }
  }

  function remove(key: string) {
    try {
      store?.removeItem(key);
    } catch {
      // Blocked storage has nothing to remove.
    }
  }

  function removeAll(prefix: string) {
    try {
      if (!store) return;
      const keys = Array.from({ length: store.length }, (_, index) => store.key(index));
      for (const key of keys) if (key?.startsWith(prefix)) store.removeItem(key);
    } catch {
      // Same as above.
    }
  }

  function storedSession(): VisitSession | null {
    const { id, expiresAt, email, server: from } = parse(SESSION_KEY) ?? {};
    if (typeof id !== "string" || typeof expiresAt !== "number") return null;
    if (from !== server || expiresAt <= now()) return null;
    return { id, expiresAt, ...(typeof email === "string" ? { email } : {}) };
  }

  let session = storedSession();
  if (!session) removeAll(PREFIX);

  /** Values read or kept in this tab; undefined means looked up and not there. */
  const values = new Map<string, unknown>();
  let unsaved = new Set<string>();

  function read(query: string): unknown {
    if (!session) return undefined;
    if (!values.has(query)) {
      const kept = parse(queryKey(query));
      const usable = kept?.version === version && kept.session === session.id;
      values.set(query, usable ? kept.value : undefined);
    }
    return values.get(query);
  }

  function save() {
    const queries = unsaved;
    unsaved = new Set();
    // Signed out in another tab since: this tab's data must not come back.
    if (!session || storedSession()?.id !== session.id) return;
    for (const query of queries)
      write(queryKey(query), { version, session: session.id, value: values.get(query) });
  }

  function forget() {
    values.clear();
    unsaved.clear();
    removeAll(queryKey(""));
    notify();
  }

  return {
    session: () => session,
    confirm(next) {
      if (session?.id !== next.id) forget();
      session = next;
      write(SESSION_KEY, { ...next, server });
    },
    end() {
      session = null;
      removeAll(PREFIX);
      forget();
    },
    forget,
    has: (query) => read(query) !== undefined,
    read,
    keep(query, value) {
      if (!session || values.get(query) === value) return;
      const first = read(query) === undefined;
      values.set(query, value);
      unsaved.add(query);
      if (unsaved.size === 1) later(save);
      if (first) notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** This browser's storage, or undefined where it's blocked (even touching it can throw). */
export function deviceStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
