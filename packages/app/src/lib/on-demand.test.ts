import { afterEach, describe, expect, it, vi } from "vitest";
import { onDemand } from "./on-demand";

afterEach(() => vi.restoreAllMocks());

describe("onDemand", () => {
  it("loads once, however often it's asked", async () => {
    const load = vi.fn(async () => "loaded");
    const part = onDemand("a part", load);
    expect(load).not.toHaveBeenCalled();
    part.preload();
    part.preload();
    expect(await part.load()).toBe("loaded");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("tells whoever waits that it failed, and tries again the next time", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const load = vi.fn(async () => "loaded").mockRejectedValueOnce(new Error("offline"));
    const part = onDemand("a part", load);
    // Preloading is a guess, so a failure is only logged: nothing is thrown at the page.
    part.preload();
    await expect(part.load()).rejects.toThrow("offline");
    expect(error).toHaveBeenCalledTimes(1);
    expect(await part.load()).toBe("loaded");
  });
});
