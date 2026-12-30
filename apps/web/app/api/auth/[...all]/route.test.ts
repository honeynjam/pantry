import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vercel from "@/vercel.json";
import { GET, POST } from "./route";

const site = "https://happy-cat-123.convex.site";

/** next.config.ts reads the addresses when it loads, like `next build` does. */
async function rewrites(env: { url?: string; site?: string }) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production"); // in dev it also reads packages/backend/.env.local
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", env.url);
  vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", env.site);
  const { default: config } = await import("@/next.config");
  const all = (await config.rewrites!()) as { source: string }[];
  return all.filter(({ source }) => source.startsWith("/api/"));
}

afterEach(() => vi.unstubAllEnvs());

describe("where next.config.ts sends /api/auth", () => {
  const straightToConvex = [{ source: "/api/auth/:path*", destination: `${site}/api/auth/:path*` }];

  it("goes to the deployment's HTTP actions", async () => {
    // With its own domain, the address can't be worked out from the other one.
    expect(await rewrites({ url: "https://data.example.com", site })).toEqual(straightToConvex);
    expect(await rewrites({ url: "https://happy-cat-123.convex.cloud" })).toEqual(straightToConvex);
  });

  it("trims a trailing slash", async () => {
    expect(await rewrites({ site: `${site}/` })).toEqual(straightToConvex);
  });

  it("stays here on a build without an address", async () => {
    expect(await rewrites({})).toEqual([]);
  });

  it("is never cached by Vercel", () => {
    expect(vercel.headers).toContainEqual({
      source: straightToConvex[0]!.source,
      headers: [{ key: "x-vercel-enable-rewrite-caching", value: "0" }],
    });
  });
});

describe("/api/auth on a build without an address", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");
    vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", "");
  });

  it.each([
    ["GET", GET],
    ["POST", POST],
  ])("answers %s with 503 and what's missing", async (method, handler) => {
    const res = await handler(new Request("http://localhost/api/auth/get-session", { method }));
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      message: expect.stringContaining("NEXT_PUBLIC_CONVEX_URL"),
    });
  });
});
