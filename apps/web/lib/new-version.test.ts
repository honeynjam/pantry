import { describe, expect, it, vi } from "vitest";
import { watchForNewVersion } from "./new-version";

/** A tab from build "one", a server that says `state.server`, and what the tab remembers over a full load. */
function tab(state: { server: string | undefined | Error; taken: string[]; time: number }) {
  const ask = vi.fn(async () => {
    if (state.server instanceof Error) throw state.server;
    return state.server;
  });
  const version = watchForNewVersion({
    build: "one",
    ask,
    taken: { read: () => state.taken, write: (builds) => (state.taken = builds) },
    now: () => state.time,
  });
  return { version, ask };
}

describe("watchForNewVersion", () => {
  it("loads in full once for a new version", async () => {
    const state = { server: "one" as string, taken: [], time: 0 };
    const { version } = tab(state);
    expect(await version.look()).toBe(false);
    expect(version.take()).toBe(false);
    state.server = "two";
    expect(await version.look()).toBe(true);
    expect(version.take()).toBe(true);
    expect(version.take()).toBe(false);
  });

  it("doesn't go round in circles when the full load brings the old page again", async () => {
    const state = { server: "two", taken: [] as string[], time: 0 };
    const first = tab(state).version;
    await first.look();
    expect(first.take()).toBe(true);
    // A proxy still had the old page, so this tab is from build "one" again.
    const second = tab(state).version;
    expect(await second.look()).toBe(false);
    expect(second.take()).toBe(false);
    // The version after that is worth another try.
    state.server = "three";
    expect(await second.look()).toBe(true);
    expect(second.take()).toBe(true);
  });

  it("takes no answer for no news", async () => {
    const state = { server: new Error("offline") as Error | undefined, taken: [], time: 0 };
    const { version } = tab(state);
    expect(await version.look()).toBe(false);
    state.server = undefined;
    expect(await version.look()).toBe(false);
    expect(version.take()).toBe(false);
  });

  it("asks only when the last answer is old enough", async () => {
    const state = { server: "one", taken: [], time: 0 };
    const { version, ask } = tab(state);
    state.time = 1000;
    version.lookIfOlderThan(1000);
    expect(ask).not.toHaveBeenCalled();
    state.time = 1001;
    version.lookIfOlderThan(1000);
    version.lookIfOlderThan(1000);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("stays put when it can't remember what it loaded for", async () => {
    const version = watchForNewVersion({
      build: "one",
      ask: async () => "two",
      taken: {
        read: () => [],
        write: () => {
          throw new Error("no storage");
        },
      },
    });
    expect(await version.look()).toBe(true);
    expect(version.take()).toBe(false);
  });
});
