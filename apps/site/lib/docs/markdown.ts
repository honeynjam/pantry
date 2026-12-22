import rehypeShiki from "@shikijs/rehype";
import type { Element, ElementContent, Root } from "hast";
import { toString } from "hast-util-to-string";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { createCssVariablesTheme } from "shiki";
import { unified } from "unified";
import { SKIP, visit } from "unist-util-visit";
import { links } from "@/lib/content";

export type TocItem = { id: string; text: string; depth: 2 | 3 };

/**
 * Links written for GitHub (README sections, repo files) point at their docs page when one exists,
 * and at the file on GitHub otherwise, so the changelog and docs can share wording with the repo.
 */
const README_SECTIONS: Record<string, string> = {
  "deploy-your-own-about-5-minutes": "/docs/deploy",
  "connect-your-agents-mcp": "/docs/agents",
  troubleshooting: "/docs/troubleshooting",
  "updating-your-instance": "/docs/updating",
  "automatic-updates-opt-in": "/docs/updating#automatic-updates-opt-in",
  "when-an-update-doesnt-deploy": "/docs/updating#when-an-update-doesnt-deploy",
  "develop-locally": "/docs/development",
};

export function rewriteHref(href: string): string {
  if (/^([a-z]+:|#|\/)/i.test(href)) return href;
  const [file = "", hash = ""] = href.split("#");
  if (/^(\.\/)?README\.md$/.test(file) && README_SECTIONS[hash]) return README_SECTIONS[hash]!;
  return `${links.repo}/blob/main/${file.replace(/^\.\//, "")}${hash ? `#${hash}` : ""}`;
}

/** Highlighting as CSS variables (--shiki-*), so one render works in light and dark (see globals.css). */
const codeTheme = createCssVariablesTheme({ name: "pantry", variablePrefix: "--shiki-" });

const LANGUAGE_NAMES: Record<string, string> = {
  shell: "Terminal",
  bash: "Terminal",
  sh: "Terminal",
  json: "JSON",
  markdown: "Markdown",
  ts: "TypeScript",
  typescript: "TypeScript",
};

const el = (
  tagName: string,
  properties: Element["properties"],
  children: ElementContent[] = [],
): Element => ({ type: "element", tagName, properties, children });

/** A 24-unit line icon, like the lucide ones the app uses. */
const icon = (className: string, shapes: Element[]): Element =>
  el(
    "svg",
    {
      className: [className],
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      ariaHidden: "true",
    },
    shapes,
  );
const path = (d: string) => el("path", { d });

const copyIcon = () =>
  icon("icon-copy", [
    el("rect", { x: "8", y: "8", width: "14", height: "14", rx: "2" }),
    path("M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"),
  ]);
const checkIcon = () => icon("icon-check", [path("M20 6 9 17l-5-5")]);
const infoIcon = () =>
  icon("docs-callout-icon", [
    el("circle", { cx: "12", cy: "12", r: "10" }),
    path("M12 16v-4"),
    path("M12 8h.01"),
  ]);

/** Collects h2/h3 for "On this page" and makes each heading a link to itself. */
function rehypeHeadings(toc: TocItem[]) {
  return () => (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName === "a" && typeof node.properties.href === "string") {
        node.properties.href = rewriteHref(node.properties.href);
        return;
      }
      if (node.tagName !== "h2" && node.tagName !== "h3") return;
      const id = String(node.properties.id ?? "");
      if (!id) return;
      toc.push({ id, text: toString(node), depth: node.tagName === "h2" ? 2 : 3 });
      // A heading that is already a link (a release in the changelog) keeps its own.
      if (node.children.some((child) => child.type === "element" && child.tagName === "a")) return;
      node.children = [
        {
          type: "element",
          tagName: "a",
          properties: { href: `#${id}`, className: ["heading-anchor"] },
          children: node.children,
        },
      ];
    });
  };
}

/**
 * Code blocks get a header (what it is, and a copy button that CopyCode wires up), quotes become
 * callouts, and tables a frame that scrolls on its own on a phone.
 */
function rehypeBlocks() {
  return (tree: Root) => {
    visit(tree, "element", (node, index, parent) => {
      if (!parent || index === undefined) return;
      if (node.tagName === "pre") {
        const code = node.children.find((child): child is Element => child.type === "element");
        const classes = code?.properties.className ?? code?.properties.class;
        const language = (Array.isArray(classes) ? classes.join(" ") : String(classes ?? "")).match(
          /language-(\S+)/,
        )?.[1];
        parent.children[index] = el("figure", { className: ["docs-code"] }, [
          el("figcaption", {}, [
            { type: "text", value: LANGUAGE_NAMES[language ?? ""] ?? "Text" },
            el("button", { type: "button", dataCopyCode: "", ariaLabel: "Copy code" }, [
              copyIcon(),
              checkIcon(),
            ]),
          ]),
          node,
        ]);
        return SKIP;
      }
      if (node.tagName === "blockquote") {
        parent.children[index] = el("aside", { className: ["docs-callout"] }, [
          infoIcon(),
          el("div", {}, node.children),
        ]);
        return SKIP;
      }
      if (node.tagName === "table") {
        parent.children[index] = el(
          "div",
          { className: ["docs-table"], role: "region", ariaLabel: "Table", tabIndex: 0 },
          [node],
        );
        return SKIP;
      }
    });
  };
}

/**
 * Markdown (GitHub-flavoured) → HTML with highlighted code and an outline. `highlight: false` skips
 * Shiki, the slow part, for callers that only need the links and headings.
 */
export async function renderMarkdown(
  markdown: string,
  { highlight = true }: { highlight?: boolean } = {},
): Promise<{ html: string; toc: TocItem[] }> {
  const toc: TocItem[] = [];
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSlug)
    .use(rehypeHeadings(toc));
  if (highlight) {
    processor.use(rehypeShiki, {
      theme: codeTheme,
      addLanguageClass: true,
      lazy: true,
      fallbackLanguage: "text",
      defaultLanguage: "text",
    });
  }
  const file = await processor.use(rehypeBlocks).use(rehypeStringify).process(markdown);
  return { html: String(file), toc };
}
