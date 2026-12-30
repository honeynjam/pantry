import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANY, KEYED_PAGES } from "./ready-made";

const screens = join(dirname(fileURLToPath(import.meta.url)), "../app/(app)/(screens)");

/** The app's pages with a key in their address, as `KEYED_PAGES` writes them. */
const keyed = readdirSync(screens, { recursive: true, encoding: "utf8" })
  .filter((file) => file.includes("[") && file.endsWith("page.tsx"))
  .map((file) => "/" + dirname(file).replaceAll(/\[(\w+)\]/g, ":$1"));

describe("ready-made pages", () => {
  it("covers every screen with a key: one that's missing here doesn't exist for a visitor", () => {
    expect(keyed.toSorted()).toEqual(KEYED_PAGES.toSorted());
  });

  it("makes each of them once", () => {
    for (const page of KEYED_PAGES) {
      const [, area, param] = page.match(/^(\/\w+)\/:(\w+)/)!;
      const layout = readFileSync(join(screens, `${area}/[${param}]/layout.tsx`), "utf8");
      expect(layout).toContain(`generateStaticParams = () => [{ ${param}: ANY }]`);
    }
    expect(ANY).toBe(encodeURIComponent(ANY));
  });
});
