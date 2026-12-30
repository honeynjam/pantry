import { brand } from "@pantry/backend/brand";
import { isSending } from "@pantry/app";
import { screenAt } from "@pantry/app/routes";
import { watchForNewVersion } from "@/lib/new-version";

const TAKEN_KEY = `${brand.name.toLowerCase()}-loaded-for`;
/** How old the last look may be when someone moves to another screen, and when they come back to the tab. */
const MOVE_MS = 5 * 60_000;
const BACK_MS = 30_000;

const version = watchForNewVersion({
  build: typeof document === "undefined" ? undefined : document.documentElement.dataset.build,
  ask: async () => {
    const response = await fetch("/api/instance?only=build", { cache: "no-store" });
    if (!response.ok) return undefined;
    const { build } = (await response.json()) as { build?: unknown };
    return typeof build === "string" ? build : undefined;
  },
  taken: {
    read: () => {
      try {
        return sessionStorage.getItem(TAKEN_KEY)?.split(" ") ?? [];
      } catch {
        return [];
      }
    },
    write: (builds) => sessionStorage.setItem(TAKEN_KEY, builds.join(" ")),
  },
});

type Router = {
  push: (to: string) => void;
  replace: (to: string, options: { scroll: boolean }) => void;
};

/**
 * Goes to an address. Between two of the app's screens only the address changes: Next follows
 * `history.pushState` and nothing is asked of the server. Everything else (sign-in, setup, onboarding) is another page
 * with files of its own, so that's Next's router.
 */
export function goTo(router: Router, to: string, replace = false) {
  const from = new URL(window.location.href);
  const target = new URL(to, from);
  if (target.href === from.href) return;
  const moves = target.pathname !== from.pathname;
  if (target.origin !== from.origin || !screenAt(from.pathname) || !screenAt(target.pathname)) {
    if (replace) router.replace(to, { scroll: false });
    else router.push(to);
    return;
  }
  // Not while something typed is still on its way: loading would cut it off, so the browser asks first. The next move
  // does.
  if (moves && !isSending() && version.take()) {
    window.location[replace ? "replace" : "assign"](to);
    return;
  }
  window.history[replace ? "replaceState" : "pushState"](null, "", to);
  if (moves) version.lookIfOlderThan(MOVE_MS);
}

/** Looks for a new version when it could matter. Returns how to stop. */
export function followVersions(onPartMissing: (handler: () => void) => () => void): () => void {
  const back = () => {
    if (document.visibilityState === "visible") version.lookIfOlderThan(BACK_MS);
  };
  // Where someone last typed something: a page isn't loaded again over text that may not be saved.
  let typedAt: string | null = null;
  const typed = () => {
    typedAt = window.location.pathname;
  };
  document.addEventListener("visibilitychange", back);
  document.addEventListener("input", typed, true);
  // Somebody waits for a file that can't be fetched. That can be the connection (they can try again), or a new version
  // took the place of the file: ask which.
  const stop = onPartMissing(() => {
    void version.look().then((isNew) => {
      if (isNew && typedAt !== window.location.pathname && version.take()) window.location.reload();
    });
  });
  return () => {
    document.removeEventListener("visibilitychange", back);
    document.removeEventListener("input", typed, true);
    stop();
  };
}
