// Tests for the web build step of vercel-build.sh: which Convex addresses the app is built with.
// Run with: node --test "scripts/*.test.mjs"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "vercel-build.sh");

// Stands in for pnpm, so nothing is built.
const bin = mkdtempSync(join(tmpdir(), "vercel-build-"));
after(() => rmSync(bin, { recursive: true }));
writeFileSync(
  join(bin, "pnpm"),
  '#!/bin/sh\necho "$* with $NEXT_PUBLIC_CONVEX_URL and $NEXT_PUBLIC_CONVEX_SITE_URL"\n',
);
chmodSync(join(bin, "pnpm"), 0o755);

/** What `convex deploy --cmd` runs, with the variables it sets. */
function webBuild(env) {
  const run = spawnSync("bash", [script, "--web"], {
    encoding: "utf8",
    env: { PATH: `${bin}${delimiter}${process.env.PATH}`, ...env },
  });
  return { status: run.status, built: run.stdout.trim().split("\n").at(-1), stderr: run.stderr };
}

describe("vercel-build.sh --web", () => {
  const url = "https://data.example.com";
  const site = "https://http.example.com";

  test("builds with the HTTP actions address convex deploy passes", () => {
    for (const name of ["VITE_CONVEX_SITE_URL", "CONVEX_SITE_URL"]) {
      const { built } = webBuild({ NEXT_PUBLIC_CONVEX_URL: url, [name]: site });
      assert.equal(built, `run build with ${url} and ${site}`, name);
    }
  });

  test("works it out from the Convex address when convex deploy passes none", () => {
    const { built } = webBuild({ NEXT_PUBLIC_CONVEX_URL: "https://happy-cat-123.convex.cloud" });
    assert.equal(
      built,
      "run build with https://happy-cat-123.convex.cloud and https://happy-cat-123.convex.site",
    );
  });

  test("stops without a Convex address", () => {
    const { status, stderr } = webBuild({});
    assert.notEqual(status, 0);
    assert.match(stderr, /NEXT_PUBLIC_CONVEX_URL/);
  });
});
