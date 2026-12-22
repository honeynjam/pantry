"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@pantry/ui/lib/utils";
import { DOCS_NAV, docHref } from "@/lib/docs/nav";
import { PageIcon } from "./page-icon";

/** The page tree: a quiet label per section, then its pages. The current page is tinted blue. */
export function DocsNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Docs" className="flex flex-col gap-6">
      {DOCS_NAV.map((section) => (
        <div key={section.title}>
          <h2 className="text-muted-foreground px-3 pb-1.5 font-sans text-xs tracking-normal">
            {section.title}
          </h2>
          <ul className="flex flex-col gap-px">
            {section.pages.map((page) => {
              const href = docHref(page.slug);
              const active = pathname === href;
              return (
                <li key={page.slug}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-8 items-center gap-2.5 rounded-sm px-3 text-sm transition-colors duration-(--duration-instant) [--focus-outline-offset:-2px] max-lg:h-11",
                      active
                        ? "bg-selected text-link font-medium"
                        : "text-text-secondary hover:bg-accent hover:text-foreground",
                    )}
                  >
                    <PageIcon slug={page.slug} className="size-4 shrink-0" />
                    <span className="truncate">{page.title}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
