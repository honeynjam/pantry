"use client";

import * as React from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { Button } from "@pantry/ui/components/button";
import { Sheet, SheetContent, SheetTitle } from "@pantry/ui/components/sheet";
import { brandName, links, nav } from "@/lib/content";
import { formatStars } from "@/lib/format";
import { DeployButton } from "./cta";
import { GitHubLogo } from "./logos";
import { PantryLogo } from "./pantry-logo";
import { Container } from "./section";
import { ThemeToggle } from "./theme";

export function SiteNav({ stars }: { stars: number | null }) {
  const [menuOpen, setMenuOpen] = React.useState(false);

  return (
    <header className="bg-background border-border-subtle sticky top-0 z-40 border-b">
      <Container className="flex h-14 items-center gap-1">
        <Link href="/" aria-label={`${brandName} home`} className="mr-5 flex rounded-sm text-lg">
          <PantryLogo playful />
        </Link>
        <nav aria-label="Main" className="flex items-center max-md:hidden">
          {nav.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-text-secondary hover:text-foreground flex h-8 items-center rounded-sm px-3 text-base transition-colors duration-(--duration-instant)"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <Button
            variant="ghost"
            nativeButton={false}
            render={<a href={links.repo} />}
            className="max-md:hidden"
          >
            <GitHubLogo className="size-4" />
            GitHub
            {stars !== null && (
              <span className="text-muted-foreground tabular">{formatStars(stars)}</span>
            )}
          </Button>
          <DeployButton size="sm" variant="outline" className="ml-1 max-sm:hidden" />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open the menu"
            onClick={() => setMenuOpen(true)}
            className="md:hidden"
          >
            <Menu />
          </Button>
        </div>
      </Container>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="w-72 max-w-[85vw]">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <nav aria-label="Main" className="flex flex-1 flex-col px-3 pt-14 pb-4">
            {[...nav, { label: "GitHub", href: links.repo }].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="text-foreground hover:bg-accent flex h-11 items-center rounded-sm px-3 text-lg transition-colors duration-(--duration-instant)"
              >
                {link.label}
              </Link>
            ))}
            <DeployButton className="mt-auto" />
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  );
}
