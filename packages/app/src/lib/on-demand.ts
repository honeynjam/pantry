import { useSyncExternalStore } from "react";

let onMissing: (() => void) | null = null;

/**
 * For the host: a part somebody is waiting for couldn't be fetched. On the web that can mean there's a new version and
 * the files of this one are gone. Returns how to stop listening.
 */
export function onPartMissing(handler: () => void): () => void {
  onMissing = handler;
  return () => {
    if (onMissing === handler) onMissing = null;
  };
}

/**
 * A part of the app that's loaded when it's needed rather than with every page. `preload` it once it looks
 * likely (idle, a pointer on its button), then show it when `useLoaded` has it, the way a screen waits for
 * its query, or `await load()` first.
 *
 * Deliberately not React.lazy + Suspense: React throttles revealing suspended content (~300 ms), which made
 * the issue page appear later than its editor and its data did.
 */
export function onDemand<T>(what: string, load: () => Promise<T>) {
  let loaded: T | null = null;
  let loading: Promise<T> | null = null;
  let failed = false;
  /** Somebody is waiting for it, so a failure matters: more than `preload` asked. */
  let wanted = false;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());

  function start(): Promise<T> {
    if (loading) return loading;
    if (failed) {
      failed = false;
      tell();
    }
    loading = load().then(provide, (error: unknown) => {
      // A chunk that failed to load (offline, a deploy in between): the next one that needs it retries.
      loading = null;
      failed = true;
      console.error(`Couldn't load ${what}`, error);
      tell();
      if (wanted) onMissing?.();
      wanted = false;
      throw error;
    });
    return loading;
  }

  function provide(value: T): T {
    if (loaded === null) {
      loaded = value;
      failed = false;
      loading = Promise.resolve(value);
      tell();
    }
    return loaded;
  }

  function want(): Promise<T> {
    wanted = true;
    return start();
  }

  function preload() {
    start().catch(() => {}); // Already in the console.
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
  function subscribeAndLoad(listener: () => void) {
    const stop = subscribe(listener);
    want().catch(() => {}); // Already in the console.
    return stop;
  }
  const read = () => loaded;
  const none = () => null;
  const readFailed = () => failed;

  return {
    /** Loads it. Rejects when that fails, for a caller that has somebody waiting. */
    load: want,
    preload,
    /** Hands it in without loading: for a page that brings this part with its own files. */
    provide,
    /** It once it has loaded, null until then; starts loading it if nobody has. */
    useLoaded: (): T | null => useSyncExternalStore(subscribeAndLoad, read, none),
    /** The same, but leaves loading it to others: for what every page has room for and few people open. */
    useIfLoaded: (): T | null => useSyncExternalStore(subscribe, read, none),
    /** Whether the last try failed. `load` tries again. */
    useFailed: (): boolean => useSyncExternalStore(subscribe, readFailed, () => false),
  };
}
