import { describe, expect, it } from "vitest";
import { DOC_PAGES, docHref } from "./nav";
import { searchDocs, type SearchEntry } from "./search";
import { buildSearchIndex } from "./search-index";

const entry = (page: string, heading: string | undefined, text: string): SearchEntry => ({
  href: `/docs/${page}#${heading ?? ""}`,
  slug: page,
  page,
  heading,
  text,
});

describe("searchDocs", () => {
  const entries = [
    entry("Issues", undefined, "Statuses, priorities and labels."),
    entry("Issues", "Drag and drop", "Drag a card to another column to change its status."),
    entry("Deploy", "Custom domain", "Add the domain in Vercel, then redeploy."),
  ];

  it("needs every word, in any order", () => {
    expect(searchDocs(entries, "drop drag").map((hit) => hit.heading)).toEqual(["Drag and drop"]);
    expect(searchDocs(entries, "drag vercel")).toEqual([]);
  });

  it("ranks a title match over a mention in the text", () => {
    expect(searchDocs(entries, "status").map((hit) => hit.page)).toEqual(["Issues", "Issues"]);
    expect(searchDocs(entries, "deploy")[0]!.page).toBe("Deploy");
  });

  it("shows the text around the match", () => {
    expect(searchDocs(entries, "vercel")[0]!.excerpt).toContain("in Vercel");
  });

  it("finds nothing for an empty query", () => {
    expect(searchDocs(entries, "  ")).toEqual([]);
  });
});

describe("the index", () => {
  it("covers every page, and finds tools, shortcuts and settings", async () => {
    const index = await buildSearchIndex();
    const pages = new Set(index.map((item) => item.href.replace(/#.*/, "")));
    expect([...pages].sort()).toEqual(DOC_PAGES.map((page) => docHref(page.slug)).sort());
    expect(searchDocs(index, "get_issue")[0]!.href).toBe("/docs/mcp-tools#get_issue");
    expect(searchDocs(index, "troubleshooting")[0]!.href).toBe("/docs/troubleshooting");
    expect(searchDocs(index, "linear csv").length).toBeGreaterThan(0);
  });
});
