import { afterEach, describe, expect, it, vi } from "vitest";
import { onDemand, onPartMissing } from "./on-demand";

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

  it("tells the host when a part somebody waits for is missing, and not when it was only a guess", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const missing = vi.fn();
    const stop = onPartMissing(missing);
    const part = onDemand("a part", () => Promise.reject(new Error("gone")));
    part.preload();
    await new Promise((resolve) => setTimeout(resolve));
    expect(missing).not.toHaveBeenCalled();
    await expect(part.load()).rejects.toThrow("gone");
    expect(missing).toHaveBeenCalledTimes(1);
    stop();
    await expect(part.load()).rejects.toThrow("gone");
    expect(missing).toHaveBeenCalledTimes(1);
  });

  it("doesn't load what a page brought itself", async () => {
    const load = vi.fn(async () => "loaded");
    const part = onDemand("a part", load);
    part.provide("brought");
    part.preload();
    expect(await part.load()).toBe("brought");
    expect(load).not.toHaveBeenCalled();
  });
});
