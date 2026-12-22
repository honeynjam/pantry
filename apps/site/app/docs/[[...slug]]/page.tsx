import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ChevronRight } from "lucide-react";
import { McpToolsReference, mcpToolsToc } from "@/components/docs/mcp-tools-reference";
import { PageActions } from "@/components/docs/page-actions";
import { ShortcutsReference, shortcutsToc } from "@/components/docs/shortcuts-reference";
import { Toc } from "@/components/docs/toc";
import { cn } from "@pantry/ui/lib/utils";
import { brandName, links } from "@/lib/content";
import { renderMarkdown, type TocItem } from "@/lib/docs/markdown";
import { DOC_PAGES, DOCS_NAV, docHref, findDoc, neighbours, type DocPage } from "@/lib/docs/nav";
import { readChangelog, readDocMarkdown } from "@/lib/docs/source";

export const dynamicParams = false;

export function generateStaticParams() {
  return DOC_PAGES.map((page) => ({ slug: page.slug ? page.slug.split("/") : [] }));
}

type Props = { params: Promise<{ slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = findDoc((await params).slug?.join("/") ?? "");
  if (!page) return {};
  const title = page.slug ? `${page.title} · ${brandName} docs` : `${brandName} docs`;
  return { title, description: page.description, alternates: { canonical: docHref(page.slug) } };
}

/** Where to fix a page: its markdown file, or the code a generated page is read from. */
function sourceUrl(page: DocPage): string {
  const blob = `${links.repo}/blob/main`;
  if (page.generated === "mcp-tools") return `${blob}/packages/mcp/src/tools.ts`;
  if (page.generated === "keyboard-shortcuts") return `${blob}/packages/app/src/shortcuts.ts`;
  if (page.generated === "changelog") return `${blob}/CHANGELOG.md`;
  return `${links.repo}/edit/main/apps/site/content/docs/${page.slug || "index"}.md`;
}

type Body = { content: React.ReactNode; toc: TocItem[]; markdown?: string };

async function body(page: DocPage): Promise<Body> {
  if (page.generated === "mcp-tools") return { content: <McpToolsReference />, toc: mcpToolsToc() };
  if (page.generated === "keyboard-shortcuts") {
    return { content: <ShortcutsReference />, toc: shortcutsToc() };
  }
  const changelog = page.generated === "changelog";
  const markdown = changelog ? await readChangelog() : await readDocMarkdown(page.slug);
  const { html, toc } = await renderMarkdown(markdown);
  return {
    content: <div className="docs-prose" dangerouslySetInnerHTML={{ __html: html }} />,
    // Every release has the same "Added" and "Fixed" under it, so its outline is the releases alone.
    toc: changelog ? toc.filter((item) => item.depth === 2) : toc,
    markdown: changelog ? undefined : `# ${page.title}\n\n${page.description}\n\n${markdown}`,
  };
}

export default async function DocPageView({ params }: Props) {
  const page = findDoc((await params).slug?.join("/") ?? "");
  if (!page) notFound();
  const section = DOCS_NAV.find((entry) => entry.pages.includes(page));
  const { content, toc, markdown } = await body(page);
  const { previous, next } = neighbours(page.slug);
  const actions = (
    <PageActions
      markdown={markdown}
      sourceUrl={sourceUrl(page)}
      sourceLabel={page.generated ? "See the source on GitHub" : "Edit on GitHub"}
    />
  );

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_17rem]">
      <main id="content" className="mx-auto w-full max-w-200 min-w-0 px-5 pt-8 pb-16 sm:px-12">
        <nav aria-label="Breadcrumb">
          <ol className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <li>
              <Link
                href={docHref("")}
                className="hover:text-foreground rounded-xs transition-colors"
              >
                Docs
              </Link>
            </li>
            <li className="flex items-center gap-1.5">
              <ChevronRight className="size-3.5 opacity-70" aria-hidden />
              {section?.title}
            </li>
          </ol>
        </nav>
        <h1 className="font-display mt-3 text-3xl tracking-[-0.03em] sm:text-4xl">{page.title}</h1>
        <p className="text-text-secondary mt-2 max-w-[62ch] text-base text-pretty">
          {page.description}
        </p>

        {toc.length > 1 && (
          <details className="group border-border mt-6 rounded-lg border xl:hidden">
            <summary className="text-text-secondary flex h-11 cursor-pointer list-none items-center justify-between px-4 text-sm [&::-webkit-details-marker]:hidden">
              On this page
              <ChevronRight
                className="size-4 transition-transform duration-(--duration-fast) group-open:rotate-90 motion-reduce:transition-none"
                aria-hidden
              />
            </summary>
            <ul className="border-border-subtle border-t px-4 py-2">
              {toc.map((item) => (
                <li key={item.id} className={item.depth === 3 ? "pl-4" : undefined}>
                  <a
                    href={`#${item.id}`}
                    className="text-text-secondary hover:text-foreground block py-2 text-sm wrap-anywhere"
                  >
                    {item.text}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="mt-8">{content}</div>

        <footer className="border-border-subtle mt-16 border-t pt-6">
          <div className="-mx-2 mb-6 max-w-xs xl:hidden">{actions}</div>
          <nav aria-label="Previous and next" className="grid gap-3 sm:grid-cols-2">
            {previous && <Neighbour page={previous} direction="previous" />}
            {next && <Neighbour page={next} direction="next" />}
          </nav>
        </footer>
      </main>
      <aside
        data-toc-scroll
        aria-label="Page tools"
        className="no-scrollbar border-border-subtle sticky top-13 hidden h-[calc(100dvh-3.25rem)] overflow-y-auto border-l px-4 py-6 xl:block"
      >
        <Toc items={toc} />
        <div className="border-border-subtle mt-5 border-t pt-4 first:mt-0 first:border-0 first:pt-0">
          {actions}
        </div>
      </aside>
    </div>
  );
}

function Neighbour({ page, direction }: { page: DocPage; direction: "previous" | "next" }) {
  const next = direction === "next";
  return (
    <Link
      href={docHref(page.slug)}
      className={cn(
        "border-border hover:border-border-strong hover:bg-accent flex flex-col gap-1 rounded-lg border px-4.5 py-4 transition-colors duration-(--duration-instant)",
        next && "sm:col-start-2 sm:items-end sm:text-right",
      )}
    >
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        {!next && <ArrowLeft className="size-3.5" aria-hidden />}
        {next ? "Next" : "Previous"}
        {next && <ArrowRight className="size-3.5" aria-hidden />}
      </span>
      <span className="text-base font-medium">{page.title}</span>
    </Link>
  );
}
