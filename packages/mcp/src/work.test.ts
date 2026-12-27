import { ConvexError } from "convex/values";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Backend } from "./backend";
import { createWorkHandler } from "./work";

const NOW = 1_800_000_000_000;
type Work = { from: number | null; reason: string | null; polledAt: number | null };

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

/** What the loop in the pasted command does with the answer: grep -q '^work'. */
const starts = (text: string) => /^work/m.test(text);

describe("POST /api/chef/work", () => {
  afterEach(() => vi.restoreAllMocks());

  it("says work when it's time, and writes down what for", async () => {
    const { ask, writes } = setUp({ from: 0, reason: "ready:i1", polledAt: NOW });
    const res = await ask("Bearer pan_a");
    expect(res).toMatchObject({ status: 200, text: "work\n" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(writes).toEqual([{ token: "pan_a", reason: "ready:i1" }]);
  });

  it("says nothing when there is nothing, or not yet, and only sometimes writes that down", async () => {
    for (const work of [
      { from: null, reason: null },
      { from: NOW + 1, reason: "left:r1" },
    ]) {
      const recent = setUp({ ...work, polledAt: NOW - 60_000 });
      expect((await recent.ask("Bearer pan_a")).text).toBe("nothing\n");
      expect(recent.writes).toEqual([]);
      const first = setUp({ ...work, polledAt: null });
      await first.ask("Bearer pan_a");
      expect(first.writes).toEqual([{ token: "pan_a" }]);
    }
  });

  it("never starts an agent on an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = (code: string, message: string) => setUp(new ConvexError({ code, message }));
    const answers = [
      await setUp({ from: 0, reason: "ready:i1", polledAt: null }).ask(),
      await failed("INVALID_TOKEN", "This API token isn't valid or was revoked.").ask("Bearer x"),
      await failed("NOT_A_CHEF", "This token belongs to a person.").ask("Bearer x"),
      await setUp(new Error("work is down")).ask("Bearer x"),
    ];
    expect(answers.map((row) => row.status)).toEqual([401, 401, 403, 500]);
    expect(answers.filter((row) => starts(row.text))).toEqual([]);
  });
});
