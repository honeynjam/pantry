import { ConvexError } from "convex/values";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Backend } from "./backend";
import { createWorkHandler } from "./work";

const NOW = 1_800_000_000_000;
type Work = {
  from: number | null;
  reason: string | null;
  activeAt: number;
  polledAt: number | null;
  looksAt: number | null;
};
const MIN = 60_000;
/** Nothing to do, something happened just now, and it asked a minute ago. */
const idle: Work = {
  from: null,
  reason: null,
  activeAt: NOW,
  polledAt: NOW - MIN,
  looksAt: NOW,
};

function setUp(work: Work | Error) {
  const writes: Record<string, unknown>[] = [];
  const backend = {
    query: async () => {
      if (work instanceof Error) throw work;
      return work;
    },
    mutation: async (fn: Parameters<Backend["mutation"]>[0], args: Record<string, unknown>) => {
      expect(getFunctionName(fn)).toBe("mcp:markPoll");
      writes.push(args);
      return null;
    },
  } as unknown as Backend;
  const handler = createWorkHandler(backend, () => NOW);
  const ask = async (authorization?: string) => {
    const res = await handler(
      new Request("https://pantry.example.com/api/chef/work", {
        method: "POST",
        ...(authorization ? { headers: { authorization } } : {}),
      }),
    );
    return { status: res.status, text: await res.text(), headers: res.headers };
  };
  return { ask, writes };
}

/** What the loop in the pasted command does with the answer: start the agent, or sleep this many seconds. */
const loop = (text: string) => {
  const next = text.trimEnd();
  if (next === "work") return "starts";
  return next === "" ? 60 : /^\d+$/.test(next) ? Number(next) : 900;
};

describe("POST /api/chef/work", () => {
  afterEach(() => vi.restoreAllMocks());

  it("says work when it's time, and writes down what for", async () => {
    const { ask, writes } = setUp({ ...idle, from: 0, reason: "ready:i1" });
    const res = await ask("Bearer pan_a");
    expect(res).toMatchObject({ status: 200, text: "work\n" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(writes).toEqual([{ token: "pan_a", reason: "ready:i1" }]);
  });

  it("says how long to sleep, longer the quieter it has been", async () => {
    const sleeps = async (work: Partial<Work>) =>
      loop((await setUp({ ...idle, ...work }).ask("Bearer pan_a")).text);
    expect(await sleeps({})).toBe(60);
    expect(await sleeps({ activeAt: NOW - 60 * MIN })).toBe(360);
    expect(await sleeps({ activeAt: NOW - 24 * 60 * MIN })).toBe(600);
    // Something to look at in 2 minutes.
    expect(await sleeps({ activeAt: 0, from: NOW + 2 * MIN, reason: "left:r1" })).toBe(120);
  });

  it("writes down when it asks again, but not every minute", async () => {
    const writes = async (work: Partial<Work>) => {
      const { ask, writes } = setUp({ ...idle, ...work });
      await ask("Bearer pan_a");
      return writes;
    };
    expect(await writes({})).toEqual([]);
    const soon = [{ token: "pan_a", looksAt: NOW + MIN }];
    expect(await writes({ polledAt: NOW - 10 * MIN })).toEqual(soon);
    // The first time after its agent was at work.
    expect(await writes({ looksAt: null })).toEqual(soon);
    expect(await writes({ activeAt: NOW - 60 * MIN })).toEqual([
      { token: "pan_a", looksAt: NOW + 6 * MIN },
    ]);
  });

  it("never starts an agent on an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = (code: string, message: string) => setUp(new ConvexError({ code, message }));
    const answers = [
      await setUp({ ...idle, from: 0, reason: "ready:i1" }).ask(),
      await failed("INVALID_TOKEN", "This API token isn't valid or was revoked.").ask("Bearer x"),
      await failed("NOT_A_CHEF", "This token belongs to a person.").ask("Bearer x"),
      await setUp(new Error("work is down")).ask("Bearer x"),
    ];
    expect(answers.map((row) => row.status)).toEqual([401, 401, 403, 500]);
    // A token that can't be used won't start working by itself; trouble on the server may be over soon.
    expect(answers.map((row) => loop(row.text))).toEqual([900, 900, 900, 60]);
  });
});
