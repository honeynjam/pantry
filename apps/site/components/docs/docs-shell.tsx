"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Search, Sun } from "lucide-react";
import { Button } from "@pantry/ui/components/button";
import { Kbd } from "@pantry/ui/components/kbd";
import { Sheet, SheetContent, SheetTitle } from "@pantry/ui/components/sheet";
import { ThemeProvider, useTheme } from "@pantry/ui/lib/theme";
import { cn } from "@pantry/ui/lib/utils";
import { brandName, links } from "@/lib/content";
import { docHref } from "@/lib/docs/nav";
import { DOCS_THEME_KEY } from "@/lib/docs/theme";
import { formatStars } from "@/lib/format";
import { DeployButton } from "../cta";
import { GitHubLogo } from "../logos";
import { PantryLogo } from "../pantry-logo";
import { CopyCode } from "./copy-code";
import { DocsNav } from "./docs-nav";
import { DocsSearch } from "./docs-search";

/** The pages people come back to, as tabs. Everything else is under "Docs". */
const TABS = [
  { label: "Docs", href: docHref("") },
  { label: "MCP tools", href: docHref("mcp-tools") },
  { label: "Changelog", href: docHref("changelog") },
];

/**
 * The docs frame, after Arc's docs screen: the page tree on the left, tabs and actions along the top.
 * The page itself scrolls (not a pane inside it), so links to a heading, Back and find-in-page behave.
 */
export function DocsShell({
  stars,
  version,
  children,
}: {
  stars: number | null;
  version: string;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        event.target.closest("input, textarea, select, [contenteditable=true]") !== null;
      const palette = event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
      const slash = event.key === "/" && !typing && !event.metaKey && !event.ctrlKey;
      if (!palette && !slash) return;
      event.preventDefault();
      setSearchOpen((open) => (palette ? !open : true));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <ThemeProvider storageKey={DOCS_THEME_KEY}>
      <LeaveLight />
      <CopyCode />
      <a
        href="#content"
        className="bg-popover text-foreground shadow-overlay fixed top-2 left-2 z-50 -translate-y-16 rounded-md px-3 py-2 text-sm focus-visible:translate-y-0"
      >
        Skip to the page
      </a>
      <div className="bg-background text-foreground min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        <aside className="bg-canvas border-border-subtle sticky top-0 hidden h-dvh flex-col border-r lg:flex">
          <SidebarContents version={version} onSearch={() => setSearchOpen(true)} />
        </aside>

        <div className="min-w-0">
          <header className="border-border-subtle bg-background sticky top-0 z-30 flex h-13 items-center gap-1 border-b px-3 lg:px-4">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open the docs menu"
              onClick={() => setMenuOpen(true)}
              className="lg:hidden"
            >
              <Menu />
            </Button>
            <Link
              href="/"
              aria-label={`${brandName} home`}
              className="mr-auto px-1 text-base lg:hidden"
            >
              <PantryLogo />
            </Link>
            <Tabs />
            <div className="flex items-center gap-1 lg:ml-auto">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Search the docs"
                onClick={() => setSearchOpen(true)}
                className="lg:hidden"
              >
                <Search />
              </Button>
              <ThemeToggle />
              <Button
                variant="ghost"
                nativeButton={false}
                render={<a href={links.repo} />}
                className="max-sm:hidden"
              >
                <GitHubLogo className="size-4" />
                GitHub
                {stars !== null && (
                  <span className="text-muted-foreground tabular">{formatStars(stars)}</span>
                )}
              </Button>
              <DeployButton size="sm" className="ml-1 max-sm:hidden" />
            </div>
          </header>
          {children}
        </div>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="bg-canvas w-72 max-w-[85vw]">
          <SheetTitle className="sr-only">Docs menu</SheetTitle>
          <SidebarContents
            version={version}
            onSearch={() => {
              setMenuOpen(false);
              setSearchOpen(true);
            }}
            onNavigate={() => setMenuOpen(false)}
          />
        </SheetContent>
      </Sheet>
      <DocsSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </ThemeProvider>
  );
}

function SidebarContents({
  version,
  onSearch,
  onNavigate,
}: {
  version: string;
  onSearch: () => void;
  onNavigate?: () => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-3 p-2 pt-3.5">
        <Link
          href="/"
          aria-label={`${brandName} home`}
          className="flex h-8 w-fit items-center gap-2 rounded-sm px-2 text-base"
        >
          <PantryLogo playful />
          <span className="text-muted-foreground">Docs</span>
        </Link>
        <button
          type="button"
          onClick={onSearch}
          className="border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground flex h-8 cursor-pointer items-center gap-2.5 rounded-sm border px-2.5 text-left text-sm transition-colors duration-(--duration-instant) max-lg:h-10"
        >
          <Search className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">Search</span>
          <Kbd className="max-lg:hidden">⌘K</Kbd>
        </button>
      </div>
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto mask-[linear-gradient(to_bottom,transparent,black_0.75rem,black_calc(100%-1.5rem),transparent)] px-2 pt-3 pb-6">
        <DocsNav onNavigate={onNavigate} />
      </div>
      <Link
        href={docHref("changelog")}
        onClick={onNavigate}
        className="text-muted-foreground hover:text-foreground tabular mx-2 mb-2 flex h-8 items-center rounded-sm px-3 text-xs transition-colors duration-(--duration-instant)"
      >
        Version {version}
      </Link>
    </>
  );
}

function Tabs() {
  const pathname = usePathname();
  const current = TABS.slice(1).find((tab) => tab.href === pathname) ?? TABS[0]!;
  return (
    <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab === current ? "true" : undefined}
          className={cn(
            "flex h-8 items-center rounded-sm px-3 text-sm transition-colors duration-(--duration-instant)",
            tab === current
              ? "bg-gray-4 text-foreground font-medium"
              : "text-text-secondary hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Dark theme"
      aria-pressed={resolvedTheme === "dark"}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="dark:hidden" />
      <Moon className="hidden dark:block" />
    </Button>
  );
}

/** The landing page sets its own bands on a light root, so hand the root back when leaving the docs. */
function LeaveLight() {
  React.useEffect(
    () => () => {
      document.documentElement.classList.remove("dark");
      document.documentElement.style.colorScheme = "";
    },
    [],
  );
  return null;
}
