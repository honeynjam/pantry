"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@pantry/ui/components/command";
import { DOCS_NAV, docHref } from "@/lib/docs/nav";
import { searchDocs, type SearchEntry } from "@/lib/docs/search";
import { PageIcon } from "./page-icon";

type SearchIndex = SearchEntry[] | "loading" | "failed";

/** Fetched once per visit, the first time search opens. */
let index: Promise<SearchEntry[]> | null = null;
function loadIndex(): Promise<SearchEntry[]> {
  index ??= fetch("/docs/search-index")
    .then((response) => {
      if (!response.ok) throw new Error(`Search index: ${response.status}`);
      return response.json() as Promise<SearchEntry[]>;
    })
    .catch((error: unknown) => {
      index = null; // Try again next time.
      throw error;
    });
  return index;
}

/** Docs search (⌘K or /): every page to start with, then pages and sections as you type. */
export function DocsSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [entries, setEntries] = React.useState<SearchIndex>("loading");

  React.useEffect(() => {
    if (!open) return;
    let stale = false;
    loadIndex().then(
      (loaded) => !stale && setEntries(loaded),
      () => !stale && setEntries("failed"),
    );
    return () => {
      stale = true;
    };
  }, [open]);

  const go = (href: string) => {
    onOpenChange(false);
    setQuery("");
    router.push(href);
  };

  const hits = Array.isArray(entries) ? searchDocs(entries, query) : [];
  const searching = query.trim() !== "";

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search the docs"
      description="Type to find a page or a section, then press Enter to open it"
    >
      <Command shouldFilter={false} loop>
        <CommandInput value={query} onValueChange={setQuery} placeholder="Search the docs" />
        <CommandList>
          {searching && hits.length === 0 && (
            <CommandEmpty>
              {entries === "loading"
                ? "Searching…"
                : entries === "failed"
                  ? "Search couldn’t load. Close it and try again."
                  : `Nothing found for “${query.trim()}”.`}
            </CommandEmpty>
          )}
          {searching
            ? hits.map((hit) => (
                <CommandItem
                  key={hit.href}
                  value={hit.href}
                  onSelect={() => go(hit.href)}
                  className="h-auto min-h-9 items-start py-2"
                >
                  <PageIcon slug={hit.slug} className="mt-0.5 size-4" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate font-medium">{hit.heading ?? hit.page}</span>
                      {hit.heading && (
                        <span className="text-muted-foreground shrink-0 text-xs">{hit.page}</span>
                      )}
                    </span>
                    {hit.excerpt && (
                      <span className="text-muted-foreground block truncate text-xs">
                        {hit.excerpt}
                      </span>
                    )}
                  </span>
                </CommandItem>
              ))
            : DOCS_NAV.map((section) => (
                <CommandGroup key={section.title} heading={section.title}>
                  {section.pages.map((page) => (
                    <CommandItem
                      key={page.slug}
                      value={docHref(page.slug)}
                      onSelect={() => go(docHref(page.slug))}
                    >
                      <PageIcon slug={page.slug} />
                      <span className="truncate">{page.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
