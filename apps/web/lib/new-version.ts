/**
 * Notices that the server has another version of the web app than this tab. Moves between screens don't ask the server
 * for anything, so nothing else would, and an old tab would go on until one of its files turns out to be gone.
 *
 * It only finds out. The next move (or a part that can't be fetched) loads the page in full and gets the new version.
 */
export type NewVersion = {
  /** Asks the server now. Whether there's another version worth loading. */
  look: () => Promise<boolean>;
  /** Asks if the last answer is older than this. */
  lookIfOlderThan: (ms: number) => void;
  /**
   * Whether to load the next page in full. Says yes once for each version: if the full load brings the old page again
   * (a proxy that still has it), a second one won't help.
   */
  take: () => boolean;
};

export function watchForNewVersion({
  build,
  ask,
  taken,
  now = Date.now,
}: {
  /** The build this page came from. */
  build: string | undefined;
  /** The build the server has now. Undefined, or an error, when it can't say. */
  ask: () => Promise<string | undefined>;
  /** Builds this tab has loaded in full for. Has to survive that load. */
  taken: { read: () => string[]; write: (builds: string[]) => void };
  now?: () => number;
}): NewVersion {
  let lookedAt = now();
  let other: string | null = null;
  let asking: Promise<boolean> | null = null;

  const look = () => {
    lookedAt = now();
    asking ??= ask()
      .then(
        (current) => {
          if (!build || !current) return false;
          other = current !== build && !taken.read().includes(current) ? current : null;
          return other !== null;
        },
        () => false, // Offline, restarting, an error page: not an answer.
      )
      .finally(() => {
        asking = null;
      });
    return asking;
  };

  return {
    look,
    lookIfOlderThan: (ms) => {
      if (now() - lookedAt > ms) void look();
    },
    take: () => {
      if (other === null) return false;
      const newer = other;
      other = null;
      try {
        // The last few are enough: a server doesn't go back further than that.
        taken.write([...taken.read(), newer].slice(-10));
        return taken.read().includes(newer);
      } catch {
        return false; // Can't remember it, so it could go on forever.
      }
    },
  };
}
