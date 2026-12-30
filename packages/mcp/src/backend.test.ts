import { api } from "@pantry/backend/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { convexBackend } from "./backend";

const json = (status: number, body: unknown) => Response.json(body, { status });
const done = () => json(200, { status: "success", value: null });
const collided = () =>
  json(503, { code: "OptimisticConcurrencyControlFailure", message: "Documents changed…" });

describe("convexBackend", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const write = (backend: ReturnType<typeof convexBackend>) =>
    backend.mutation(api.mcp.markCheckIn, { token: "pan_x" });

  it("doesn't make a write wait for another agent's", async () => {
    const waiting: ((res: Response) => void)[] = [];
    const fetch = vi.fn(() => new Promise<Response>((resolve) => waiting.push(resolve)));
    vi.stubGlobal("fetch", fetch);
    const backend = convexBackend("https://happy-cat-123.convex.cloud");
    const writes = [write(backend), write(backend), write(backend)];
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledTimes(3);
    for (const answer of waiting) answer(done());
    await Promise.all(writes);
  });

  it("tries again when it collided with other writes, but not for ever", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const backend = convexBackend("https://happy-cat-123.convex.cloud");
    const fetch = vi.fn().mockImplementation(async () => collided());
    vi.stubGlobal("fetch", fetch);
    await expect(write(backend)).rejects.toThrow(/OptimisticConcurrency/);
    expect(fetch).toHaveBeenCalledTimes(5);
    fetch.mockClear().mockImplementation(async () => done());
    fetch.mockImplementationOnce(async () => collided());
    expect(await write(backend)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("never repeats a write that may have been done", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    vi.stubGlobal("fetch", fetch);
    await expect(write(convexBackend("https://happy-cat-123.convex.cloud"))).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
