#!/usr/bin/env node
// What's in a page's first-load JS: every package and every file of ours with its size, biggest first. Builds the web
// app with source maps into apps/web/.next-maps first (about 20 s); --no-build reads the last one.
// Usage: node scripts/perf/page-contents.mjs /sign-in [--no-build] [--top 40]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { routeSizes } from "./route-sizes.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const require = createRequire(import.meta.url);
const { decode } = require(
  require.resolve("@jridgewell/sourcemap-codec", {
    paths: [join(root, "node_modules/.pnpm/node_modules")],
  }),
);

const args = process.argv.slice(2);
const route = args.find((arg) => arg.startsWith("/"));
const top = args.includes("--top") ? Number(args[args.indexOf("--top") + 1]) : 40;
const dist = join(root, "apps/web/.next-maps");

if (route && !args.includes("--no-build"))
  execFileSync("pnpm", ["--filter", "@pantry/web", "build"], {
    cwd: root,
    env: { ...process.env, NEXT_DIST_DIR: ".next-maps", SOURCE_MAPS: "1" },
    stdio: ["ignore", "ignore", "inherit"],
  });
const page = route && routeSizes(dist).find((row) => row.route === route);
if (!page) {
  console.error("Which page? As it's called in apps/web/page-sizes.json, like /spaces/[key].");
  process.exit(1);
}

/** The npm package, or the file when it's ours. */
function nameOf(source) {
  const path = source.replace(/^turbopack:\/\/\/?(\[project\]\/)?/, "");
  return path.match(/node_modules\/\.pnpm\/[^/]+\/node_modules\/((@[^/]+\/)?[^/]+)/)?.[1] ?? path;
}

const bytes = new Map();
for (const file of page.files) {
  const code = readFileSync(join(dist, file), "utf8");
  const mapName = code.match(/sourceMappingURL=(\S+)\s*$/)?.[1];
  if (!mapName) {
    bytes.set(`${file} (no source map)`, code.length);
    continue;
  }
  const map = JSON.parse(
    readFileSync(join(dist, dirname(file), decodeURIComponent(mapName)), "utf8"),
  );
  const lines = code.split("\n");
  for (const section of map.sections ?? [{ offset: { line: 0, column: 0 }, map }]) {
    decode(section.map.mappings).forEach((segments, index) => {
      const text = lines[index + section.offset.line] ?? "";
      const shift = index === 0 ? section.offset.column : 0;
      segments.forEach((segment, i) => {
        if (segment.length < 2) return;
        const end = segments[i + 1] ? shift + segments[i + 1][0] : text.length;
        const name = nameOf(section.map.sources[segment[1]] ?? "?");
        bytes.set(name, (bytes.get(name) ?? 0) + Math.max(0, end - (shift + segment[0])));
      });
    });
  }
}

const kb = (n) => `${(n / 1024).toFixed(1).padStart(8)} kB`;
console.log(`${route}: ${kb(page.raw).trim()}, ${kb(page.gzip).trim()} gzip. Not compressed:`);
for (const [name, size] of [...bytes].sort((a, b) => b[1] - a[1]).slice(0, top))
  console.log(kb(size), "", name);
