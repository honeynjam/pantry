"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@pantry/ui/components/button";
import { ThemeProvider, useTheme } from "@pantry/ui/lib/theme";
import { SITE_THEME_KEY } from "@/lib/theme";

/** One theme for the landing page and the docs. */
export function SiteTheme({ children }: { children: React.ReactNode }) {
  return <ThemeProvider storageKey={SITE_THEME_KEY}>{children}</ThemeProvider>;
}

export function ThemeToggle() {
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
