import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { ANY, KEYED_PAGES } from "./lib/ready-made";

/** In local dev, pick up the URLs `convex dev` writes for packages/backend, so `pnpm dev` just works. */
function localConvexEnv(): Record<string, string> {
  try {
    const file = fileURLToPath(new URL("../../packages/backend/.env.local", import.meta.url));
    return Object.fromEntries(
      readFileSync(file, "utf8")
        .split("\n")
        .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .map((match) => [match[1]!, match[2]!.replace(/^["']|["']$/g, "")]),
    );
  } catch {
    return {};
  }
}

const isDev = process.env.NODE_ENV !== "production";
const local = isDev ? localConvexEnv() : {};
// `convex dev` names them VITE_CONVEX_* when it finds vite in packages/backend (vitest pulls it in).
const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? local.CONVEX_URL ?? local.VITE_CONVEX_URL;
const convexSiteUrl = (
  process.env.NEXT_PUBLIC_CONVEX_SITE_URL ??
  local.CONVEX_SITE_URL ??
  local.VITE_CONVEX_SITE_URL ??
  convexUrl?.replace(/\.convex\.cloud\/?$/, ".convex.site")
)?.replace(/\/+$/, "");

// Another one for every build, so an open tab can tell that the server has a newer one (lib/new-version.ts). In the
// environment, because a build reads this file in several processes.
process.env.PANTRY_BUILD_ID ??= randomUUID();

const nextConfig: NextConfig = {
  // Lets a second dev server run from the same folder (Next allows one per build dir), e.g. for tests.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // For scripts/perf/page-contents.mjs, which says what's in a page.
  productionBrowserSourceMaps: process.env.SOURCE_MAPS === "1",
  // Only the palette's package asks for it, and never uses it: 16 kB less on every page.
  turbopack: { resolveAlias: { "@radix-ui/react-dialog": "./lib/no-radix-dialog.ts" } },
  transpilePackages: ["@pantry/ui", "@pantry/app", "@pantry/backend", "@pantry/mcp"],
  async rewrites() {
    return [
      ...KEYED_PAGES.map((source) => ({ source, destination: source.replace(/:\w+/, ANY) })),
      // Every page waits for the sign-in check, so it goes straight to Better Auth in Convex instead of through a
      // server function. The browser still talks to our own address, so cookies stay first-party. A build without the
      // address only has the route in app/api/auth.
      ...(convexSiteUrl
        ? [{ source: "/api/auth/:path*", destination: `${convexSiteUrl}/api/auth/:path*` }]
        : []),
    ];
  },
  async headers() {
    return [
      // Next lets shared caches keep a ready-made page for a year. Vercel empties its own on every deploy; any other
      // cache would go on handing out pages whose scripts are gone, so it has to ask first.
      ...(process.env.VERCEL
        ? []
        : [
            {
              source: "/((?!_next/|api/|sign-in|sign-up|oauth/).*)",
              headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }],
            },
          ]),
      // The MCP OAuth consent screen can't be framed (clickjacking an "Allow" press).
      {
        source: "/oauth/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  env: Object.fromEntries(
    Object.entries({
      NEXT_PUBLIC_CONVEX_URL: convexUrl,
      NEXT_PUBLIC_CONVEX_SITE_URL: convexSiteUrl,
      PANTRY_BUILD_ID: process.env.PANTRY_BUILD_ID,
    }).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
    ),
  ),
};

export default nextConfig;
