import { helpSections } from "@pantry/app/shortcuts";
import type { Element, Root } from "hast";
import { toString } from "hast-util-to-string";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { toolDocs, TOOL_GROUPS } from "./mcp";
import { DOC_PAGES, docHref, type DocPage } from "./nav";
import type { SearchEntry } from "./search";
import { slugId } from "./slug";
import { readChangelog, readDocMarkdown } from "./source";

const squash = (value: string) => value.replace(/\s+/g, " ").trim();

/** Splits a page at its h2s and h3s, so a result can link straight to the right section. */
async function markdownEntries(page: DocPage, markdown: string): Promise<SearchEntry[]> {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkRehype).use(rehypeSlug);
  const tree = (await processor.run(processor.parse(markdown))) as Root;
  const base = { slug: page.slug, page: page.title };
  const entries: SearchEntry[] = [{ ...base, href: docHref(page.slug), text: page.description }];
  for (const node of tree.children) {
    if (node.type !== "element") continue;
    const element = node as Element;
    const id = element.properties.id;
    if (/^h[23]$/.test(element.tagName) && id) {
      entries.push({
        ...base,
        href: `${docHref(page.slug)}#${id}`,
        heading: toString(element),
        text: "",
      });
    } else {
      const entry = entries.at(-1)!;
      entry.text = squash(`${entry.text} ${toString(element)}`);
    }
  }
  return entries;
}

function generatedEntries(page: DocPage): SearchEntry[] {
  const base = { slug: page.slug, page: page.title };
  const href = docHref(page.slug);
  const opening: SearchEntry = { ...base, href, text: page.description };
  if (page.generated === "mcp-tools") {
    const docs = new Map(toolDocs().map((doc) => [doc.name, doc]));
    return [
      opening,
      ...TOOL_GROUPS.flatMap((group) => group.tools).flatMap((name) => {
        const doc = docs.get(name);
        if (!doc) return [];
        const params = doc.params.map((param) => param.name).join(" ");
        return [
          {
            ...base,
            href: `${href}#${name}`,
            heading: name,
            text: squash(`${doc.description} ${params}`),
          },
        ];
      }),
    ];
  }
  return [
    opening,
    ...helpSections().map((section) => ({
      ...base,
      href: `${href}#${slugId(section.group)}`,
      heading: section.group,
      text: section.rows.map((row) => row.label).join(", "),
    })),
  ];
}

/** Everything the docs search looks through, in sidebar order. */
export async function buildSearchIndex(): Promise<SearchEntry[]> {
  const entries = await Promise.all(
    DOC_PAGES.map(async (page) => {
      if (page.generated === "changelog") return markdownEntries(page, await readChangelog());
      if (page.generated) return generatedEntries(page);
      return markdownEntries(page, await readDocMarkdown(page.slug));
    }),
  );
  return entries.flat();
}
