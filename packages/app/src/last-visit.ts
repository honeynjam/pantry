import { brand } from "@pantry/backend/brand";
import { whenIdle } from "./lib/when-idle";

/**
 * What the app showed last on this device, so opening it again starts from there instead of a loading
 * screen; the live data replaces it a moment later. It holds the signed-in session's id (never its
 * token), the few queries the shell and Home are made of, and the lists and issues opened last.
 *
 * It must never show one person's data to another, so everything here belongs to one session: signing
 * out, another session or an expired one empties it, in every open tab, and nothing is kept again until
 * somebody signs in.
 */
export type LastVisit = {
  /** The last session on this device that can still be valid. The server has the last word. */
  session: () => VisitSession | null;
  /** The server confirmed this session. Another session's data goes. */
  confirm: (session: VisitSession) => void;
  /**
   * Somebody signed out here. That counts at once, in every open tab and after a reload, even if the server
   * never hears of it: until somebody signs in again, that session is over on this device. So is an older one that
   * a tab still shows.
   */
  signOut: () => void;
  /** The sessions that were signed out here, until the server says they're gone too or another one starts. */
  signedOut: () => readonly string[];
  /** The session another tab started, until this one has heard of it from the server too. */
  startedElsewhere: () => string | null;
  /** The server says nobody is signed in: drop everything. */
  end: () => void;
  /** Drop the kept data but not the session (it's unusable, or this account has no access). */
  forget: () => void;
  has: (name: string) => boolean;
  read: (name: string) => unknown;
  keep: (name: string, value: unknown) => void;
  /** This one is gone, or unusable. */
  drop: (name: string) => void;
  /** Drop every copy whose name doesn't pass. */
  dropUnless: (stays: (name: string) => boolean) => void;
  /** Told when kept data goes away or first arrives, and when a session ends. */
  subscribe: (listener: () => void) => () => void;
};

export type VisitSession = { id: string; expiresAt: number; email?: string };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** Another tab changed what's stored: which key (null: all of them), and what it says now. */
export type StoreListener = (key: string | null, value: string | null) => void;

/**
 * Raise it when the result of a kept query (use-kept-query.ts) changes shape: a copy is only read by an app
 * that expects its shape. kept-shape.test.ts fails until you do.
 */
export const KEPT_SHAPE = 1;

/** Of these only the last few opened stay. The other copies there's one of. */
export const MOST_KEPT: Record<string, number> = { list: 5, issue: 10 };

/** Browsers allow about 5 MB per site. One huge copy isn't worth it; that page then loads as usual. */
export const MAX_KEPT_LENGTH = 1_000_000;
/** All copies together. When there's no room, the lists and issues opened longest ago go first. */
export const MAX_TOTAL_LENGTH = 2_000_000;

/** An older copy is deleted, not shown. */
export const KEPT_FOR_MS = 7 * 24 * 60 * 60 * 1000;

const PREFIX = `${brand.name.toLowerCase()}-last-visit:`;
const SESSION_KEY = `${PREFIX}session`;
const COPY = `${PREFIX}query:`;

const NONE: readonly string[] = [];

/** "issue" of "issue:PAN-1". */
const kindOf = (name: string) => name.split(":", 1)[0]!;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function parse(text: string | null | undefined): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text ?? "null");
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

/** On the device a copy is two lines: about it, then the data. The first is enough to tidy up by. */
const firstLine = (text: string) => text.slice(0, Math.max(0, text.indexOf("\n")));

export function createLastVisit({
  server,
  store,
  elsewhere,
  shape = KEPT_SHAPE,
  now = Date.now,
  later = whenIdle,
}: {
  /** The Convex deployment: data from one server is never shown for another. */
  server: string;
  /** Where to keep it. Undefined (storage blocked): nothing is kept, everything else works. */
  store: Store | undefined;
  /** Calls the listener when another tab changes the store. */
  elsewhere?: (listener: StoreListener) => void;
  shape?: number;
  now?: () => number;
  later?: (task: () => void) => void;
}): LastVisit {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  // Storage can be blocked or full: then there's nothing to read or remove, and nothing is kept.
  function get(key: string): string | null {
    try {
      return store?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  function set(key: string, text: string) {
    try {
      store?.setItem(key, text);
    } catch {
      remove(key);
    }
  }
  function remove(key: string) {
    try {
      store?.removeItem(key);
    } catch {
      // Same as above.
    }
  }
  function keysOf(prefix: string): string[] {
    try {
      if (!store) return [];
      return Array.from({ length: store.length }, (_, index) => store.key(index)).filter(
        (key) => key !== null && key.startsWith(prefix),
      ) as string[];
    } catch {
      return [];
    }
  }

  function readSession(text: string | null): {
    session: VisitSession | null;
    over: readonly string[];
  } {
    const { id, expiresAt, email, signedOut, server: from } = parse(text) ?? {};
    if (from !== server) return { session: null, over: NONE };
    if (Array.isArray(signedOut)) return { session: null, over: signedOut as string[] };
    if (typeof id !== "string" || typeof expiresAt !== "number" || expiresAt <= now())
      return { session: null, over: NONE };
    const session = { id, expiresAt, ...(typeof email === "string" ? { email } : {}) };
    return { session, over: NONE };
  }
  const stored = () => readSession(get(SESSION_KEY));

  let { session, over } = stored();
  let started: string | null = null;
  /** The last one this tab had. It can still be on screen after another tab started a newer one. */
  let shown = session?.id;
  if (!session) keysOf(over.length > 0 ? COPY : PREFIX).forEach(remove);

  type Kept = { at: number; value: unknown };
  /** Copies read or kept in this tab; null means looked up and not there. The latest opened last. */
  const copies = new Map<string, Kept | null>();
  let unsaved = new Set<string>();

  const fresh = (at: unknown): at is number =>
    typeof at === "number" && Math.abs(now() - at) <= KEPT_FOR_MS;

  /** When a stored copy was kept, or null if it can't be used: too old, damaged, or not this session's. */
  function keptAt(text: string): number | null {
    const about = parse(firstLine(text));
    const usable = about?.shape === shape && about.session === session?.id && fresh(about.at);
    return usable ? (about.at as number) : null;
  }

  function lookUp(name: string): Kept | null {
    const text = get(COPY + name);
    if (text === null) return null;
    const at = keptAt(text);
    try {
      if (at !== null) return { at, value: JSON.parse(text.slice(text.indexOf("\n") + 1)) };
    } catch {
      // Damaged.
    }
    remove(COPY + name);
    return null;
  }

  function read(name: string): unknown {
    if (!session) return undefined;
    if (!copies.has(name)) copies.set(name, lookUp(name));
    const copy = copies.get(name);
    return copy && fresh(copy.at) ? copy.value : undefined;
  }

  /** The copies on the device, the longest unopened first. Ones that can't be used any more go. */
  function storedCopies(): { name: string; at: number; length: number }[] {
    const usable = [];
    for (const key of keysOf(COPY)) {
      const text = get(key) ?? "";
      const at = keptAt(text);
      if (at === null) remove(key);
      else usable.push({ name: key.slice(COPY.length), at, length: text.length });
    }
    return usable.sort((a, b) => a.at - b.at);
  }

  function put(name: string, { at, value }: Kept) {
    // An older copy is out of date now, whether or not this one fits.
    remove(COPY + name);
    const text = `${JSON.stringify({ shape, session: session?.id, at })}\n${JSON.stringify(value)}`;
    if (text.length > MAX_KEPT_LENGTH) return;
    const kind = kindOf(name);
    const others = storedCopies();
    let total = others.reduce((sum, copy) => sum + copy.length, text.length);
    let tooMany =
      others.filter((copy) => kindOf(copy.name) === kind).length +
      1 -
      (MOST_KEPT[kind] ?? Infinity);
    for (const copy of others) {
      const copyKind = kindOf(copy.name);
      if (!(copyKind in MOST_KEPT)) continue;
      const surplus = copyKind === kind && tooMany > 0;
      if (!surplus && total <= MAX_TOTAL_LENGTH) continue;
      remove(COPY + copy.name);
      total -= copy.length;
      if (copyKind === kind) tooMany -= 1;
    }
    if (total <= MAX_TOTAL_LENGTH) set(COPY + name, text);
  }

  /** Signed out in another tab since: this tab's data must not come back. */
  const stillOurs = () => session !== null && stored().session?.id === session.id;

  function save() {
    const names = unsaved;
    unsaved = new Set();
    if (!stillOurs()) return;
    for (const name of names) {
      const copy = copies.get(name);
      if (copy) put(name, copy);
    }
  }

  function empty() {
    copies.clear();
    unsaved.clear();
  }

  function forget() {
    empty();
    keysOf(COPY).forEach(remove);
    notify();
  }

  function drop(name: string) {
    copies.set(name, null);
    unsaved.delete(name);
    remove(COPY + name);
  }

  // Also when this tab has no session (any more): what's on screen may still be one's that is over by now.
  elsewhere?.((key, value) => {
    if (key !== null && key !== SESSION_KEY) return;
    const next = readSession(key === null ? null : value);
    if (next.over.length > 0) over = shown ? [...new Set([...next.over, shown])] : next.over;
    started = next.session && next.session.id !== session?.id ? next.session.id : null;
    if (session && next.session?.id === session.id) return;
    session = null;
    empty();
    notify();
  });
  if (session)
    later(() => {
      if (stillOurs()) storedCopies();
    });

  return {
    session: () => session,
    confirm(next) {
      const before = stored();
      if (before.over.includes(next.id)) over = before.over;
      if (over.includes(next.id)) {
        // Signed out in a tab this one hasn't heard from yet.
        if (session) forget();
        session = null;
        return;
      }
      over = NONE;
      started = null;
      if (session?.id !== next.id) {
        empty();
        if (before.session?.id !== next.id) keysOf(COPY).forEach(remove);
        notify();
      }
      session = next;
      shown = next.id;
      set(SESSION_KEY, JSON.stringify({ ...next, server }));
    },
    signOut() {
      const ids = [shown, stored().session?.id].filter((id) => id !== undefined);
      if (ids.length > 0) over = [...new Set(ids)];
      session = null;
      started = null;
      if (over.length > 0) set(SESSION_KEY, JSON.stringify({ signedOut: over, server }));
      forget();
    },
    signedOut: () => over,
    startedElsewhere: () => started,
    end() {
      session = null;
      over = NONE;
      started = null;
      shown = undefined;
      keysOf(PREFIX).forEach(remove);
      forget();
    },
    forget,
    has: (name) => read(name) !== undefined,
    read,
    keep(name, value) {
      if (!session) return;
      const first = read(name) === undefined;
      copies.delete(name);
      copies.set(name, { at: now(), value });
      const kind = kindOf(name);
      const peers = [...copies.keys()].filter((other) => kindOf(other) === kind);
      for (const old of peers.slice(0, -(MOST_KEPT[kind] ?? peers.length))) copies.delete(old);
      unsaved.add(name);
      if (unsaved.size === 1) later(save);
      if (first) notify();
    },
    drop,
    dropUnless(stays) {
      const names = new Set([
        ...copies.keys(),
        ...keysOf(COPY).map((key) => key.slice(COPY.length)),
      ]);
      for (const name of names) if (!stays(name)) drop(name);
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

/** Other tabs' changes to it. For as long as the page lives, like the store that listens. */
export function onDeviceStorage(listener: StoreListener) {
  window.addEventListener("storage", (event) => listener(event.key, event.newValue));
}
