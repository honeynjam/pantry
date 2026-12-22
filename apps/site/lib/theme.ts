import { themeInitScript } from "@pantry/ui/lib/theme-script";

/** Where the site remembers light or dark. Without a choice it follows the system. */
export const SITE_THEME_KEY = "pantry-site-theme";

/** Runs in <head>, before the first paint. */
export const siteThemeScript = themeInitScript(SITE_THEME_KEY);
