import { useSyncExternalStore } from "react";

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
  const listeners = new Set<() => void>();

  function start(): Promise<T> {
    loading ??= load().then(
      (value) => {
        loaded = value;
        for (const listener of listeners) listener();
        return value;
      },
      (error: unknown) => {
        // A chunk that failed to load (offline, a deploy in between): the next one that needs it retries.
        loading = null;
        console.error(`Couldn't load ${what}`, error);
        throw error;
      },
    );
    return loading;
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
    preload();
    return stop;
  }
  const read = () => loaded;
  const none = () => null;

  return {
    /** Loads it. Rejects when that fails, for a caller that has somebody waiting. */
    load: start,
    preload,
    /** It once it has loaded, null until then; starts loading it if nobody has. */
    useLoaded: (): T | null => useSyncExternalStore(subscribeAndLoad, read, none),
    /** The same, but leaves loading it to others: for what every page has room for and few people open. */
    useIfLoaded: (): T | null => useSyncExternalStore(subscribe, read, none),
  };
}
