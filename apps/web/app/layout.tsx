import { brand } from "@pantry/backend/brand";
import { themeInitScript } from "@pantry/ui/lib/theme-script";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "./globals.css";

const THEME_STORAGE_KEY = `${brand.name.toLowerCase()}-theme`;

export const metadata: Metadata = {
  title: brand.name,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfc" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0e0f" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The build is in the page, not in a script: a script would get a new name with every build, and be downloaded again.
    <html lang="en" data-build={process.env.PANTRY_BUILD_ID} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript(THEME_STORAGE_KEY) }} />
      </head>
      <body>
        <Providers themeStorageKey={THEME_STORAGE_KEY}>{children}</Providers>
      </body>
    </html>
  );
}
