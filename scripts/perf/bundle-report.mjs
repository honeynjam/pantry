#!/usr/bin/env node
// First-load JS of every page of a `next build`, raw and gzipped, and the largest chunks.
// Usage: node scripts/perf/bundle-report.mjs [apps/web/.next] [--json]
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { routeSizes, sizer } from "./route-sizes.mjs";

const args = process.argv.slice(2);
const dist = args.find((arg) => !arg.startsWith("--")) ?? "apps/web/.next";
const asJson = args.includes("--json");

const size = sizer(dist);
const rows = routeSizes(dist, size).map(({ files, ...row }) => ({ ...row, chunks: files.length }));
const largest = readdirSync(join(dist, "static/chunks"))
  .filter((name) => name.endsWith(".js"))
  .map((name) => ({ name, ...size(join("static/chunks", name)) }))
  .sort((a, b) => b.raw - a.raw)
  .slice(0, 8);

if (asJson) {
  console.log(JSON.stringify({ routes: rows, largest }, null, 2));
} else {
  const kb = (n) => `${(n / 1024).toFixed(0)} kB`;
  console.log(`First-load JS (${relative(process.cwd(), dist)})`);
  console.log("route".padEnd(28), "raw".padStart(9), "gzip".padStart(9), "chunks".padStart(7));
  for (const row of rows)
    console.log(
      row.route.padEnd(28),
      kb(row.raw).padStart(9),
      kb(row.gzip).padStart(9),
      String(row.chunks).padStart(7),
    );
  console.log("\nLargest chunks");
  for (const chunk of largest)
    console.log(chunk.name.padEnd(28), kb(chunk.raw).padStart(9), kb(chunk.gzip).padStart(9));
}
