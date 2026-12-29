#!/usr/bin/env node
// Fails when a page loads more JavaScript than its limit in apps/web/page-sizes.json (gzipped kB before anything
// shows), so a page only gets heavier when somebody decides it. Part of `pnpm check`, after the web build.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { routeSizes } from "./perf/route-sizes.mjs";

const LIMITS = "apps/web/page-sizes.json";

/** One line for each page over its limit or without one, and for each limit without a page. */
export function problems(pages, limits) {
  const lines = [];
  for (const { route, gzip } of pages) {
    const kb = Math.ceil(gzip / 1024);
    const limit = limits[route];
    if (limit === undefined) lines.push(`${route} loads ${kb} kB and has no limit yet. Add one.`);
    else if (gzip > limit * 1024)
      lines.push(`${route} loads ${kb} kB: ${kb - limit} kB over its limit of ${limit} kB.`);
  }
  const routes = new Set(pages.map((page) => page.route));
  for (const route of Object.keys(limits))
    if (!routes.has(route)) lines.push(`${route} has a limit, but there's no such page any more.`);
  return lines;
}

/** What to do about it. The page that's furthest over says most about what came in. */
export function report(lines, pages, limits) {
  const over = (page) => page.gzip / 1024 - (limits[page.route] ?? Infinity);
  const worst = pages.toSorted((a, b) => over(b) - over(a))[0]?.route;
  return [
    "Page sizes (first-load JavaScript, gzip):",
    "",
    ...lines.map((line) => `  ${line}`),
    "",
    `See what's in a page:  node scripts/perf/page-contents.mjs "${worst}"`,
    "Load what few visits need on demand (packages/app/src/lib/on-demand.ts).",
    `If the page should be this big, raise its limit in ${LIMITS} and say why in the commit.`,
  ].join("\n");
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const limits = JSON.parse(readFileSync(join(root, LIMITS), "utf8"));
  const pages = routeSizes(join(root, "apps/web", process.env.NEXT_DIST_DIR ?? ".next"));
  const lines = problems(pages, limits);
  if (lines.length > 0) {
    console.error(report(lines, pages, limits));
    process.exit(1);
  }
  console.log(`Page sizes: ${pages.length} pages, all within their limits (${LIMITS}).`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
