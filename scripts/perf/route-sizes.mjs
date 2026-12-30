// First-load JS per route of a `next build` (Turbopack doesn't print it): the root main files plus each page's
// and its layouts' chunks from the client reference manifests. Used by bundle-report, page-contents and page-sizes.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

function* manifests(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* manifests(path);
    else if (name === "page_client-reference-manifest.js") yield path;
  }
}

/** Raw and gzipped bytes of a file in the build, each file read once. */
export function sizer(dist) {
  const sizes = new Map();
  return (file) => {
    if (!sizes.has(file)) {
      const body = readFileSync(join(dist, file));
      sizes.set(file, { raw: body.length, gzip: gzipSync(body, { level: 9 }).length });
    }
    return sizes.get(file);
  };
}

/** Every page: `{ route, files, raw, gzip }`, by route. */
export function routeSizes(dist, size = sizer(dist)) {
  const build = JSON.parse(readFileSync(join(dist, "build-manifest.json"), "utf8"));
  const rows = [];
  for (const file of manifests(join(dist, "server/app"))) {
    globalThis.__RSC_MANIFEST = {};
    new Function(readFileSync(file, "utf8"))();
    const [page, manifest] = Object.entries(globalThis.__RSC_MANIFEST)[0];
    if (page.startsWith("/_")) continue;
    const pageKey = Object.keys(manifest.entryJSFiles).find(
      (key) => key.endsWith(page) || key.endsWith(`${page}/page`),
    );
    const files = new Set(build.rootMainFiles);
    for (const [key, chunks] of Object.entries(manifest.entryJSFiles)) {
      // Layouts on the way to the page, and the page itself.
      if (key === pageKey || key.endsWith("/layout")) for (const chunk of chunks) files.add(chunk);
    }
    const row = {
      // Folders in parentheses only share a layout: they're not in the address.
      route: page.replace(/\/page$/, "").replace(/\/\([^)]+\)/g, "") || "/",
      raw: 0,
      gzip: 0,
    };
    for (const chunk of files) {
      row.raw += size(chunk).raw;
      row.gzip += size(chunk).gzip;
    }
    rows.push({ ...row, files: [...files] });
  }
  return rows.sort((a, b) => a.route.localeCompare(b.route));
}
