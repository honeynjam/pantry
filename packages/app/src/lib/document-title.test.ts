// @vitest-environment happy-dom
import { brand } from "@pantry/backend/brand";
import { beforeEach, describe, expect, it } from "vitest";
import { holdDocumentTitle } from "./document-title";

const settled = () => new Promise((resolve) => setTimeout(resolve));

describe("holdDocumentTitle", () => {
  beforeEach(() => void (document.head.innerHTML = `<title>${brand.name}</title>`));

  it("names the tab, and gives the name back", () => {
    const stop = holdDocumentTitle("My issues");
    expect(document.title).toBe(`My issues · ${brand.name}`);
    stop();
    expect(document.title).toBe(brand.name);
  });

  it("stays when the page's own title comes in later", async () => {
    const stop = holdDocumentTitle("My issues");
    document.title = brand.name;
    await settled();
    expect(document.title).toBe(`My issues · ${brand.name}`);
    document.head.innerHTML = `<title>${brand.name}</title>`;
    await settled();
    expect(document.title).toBe(`My issues · ${brand.name}`);
    stop();
  });

  it("leaves another page's title alone", async () => {
    const stop = holdDocumentTitle("My issues");
    document.title = `Sign in · ${brand.name}`;
    await settled();
    stop();
    expect(document.title).toBe(`Sign in · ${brand.name}`);
  });
});
