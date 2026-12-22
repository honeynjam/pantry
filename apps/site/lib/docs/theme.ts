import { themeInitScript } from "@pantry/ui/lib/theme-script";

/** Where the docs remember light or dark. Without a choice they follow the system. */
export const DOCS_THEME_KEY = "pantry-docs-theme";

/** Runs in <head> before the first paint, and only for the docs: the landing page themes its own bands. */
export const docsThemeScript = `if(/^\\/docs(\\/|$)/.test(location.pathname)){${themeInitScript(DOCS_THEME_KEY)}}`;
