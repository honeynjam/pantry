import assert from "node:assert/strict";
import { test } from "node:test";
import { problems, report } from "./page-sizes.mjs";

const page = (route, kb) => ({ route, gzip: kb * 1024 });

test("pages within their limit are fine", () => {
  assert.deepEqual(
    problems([page("/", 390), page("/sign-in", 250)], { "/": 395, "/sign-in": 250 }),
    [],
  );
});

test("says which page is over, and by how much", () => {
  const pages = [page("/", 390), page("/sign-in", 381.2)];
  const limits = { "/": 385, "/sign-in": 250 };
  const lines = problems(pages, limits);
  assert.deepEqual(lines, [
    "/ loads 390 kB: 5 kB over its limit of 385 kB.",
    "/sign-in loads 382 kB: 132 kB over its limit of 250 kB.",
  ]);
  assert.match(report(lines, pages, limits), /page-contents\.mjs "\/sign-in"/);
});

test("a new page needs a limit, and an old limit a page", () => {
  assert.deepEqual(problems([page("/new", 100)], { "/gone": 200 }), [
    "/new loads 100 kB and has no limit yet. Add one.",
    "/gone has a limit, but there's no such page any more.",
  ]);
});
