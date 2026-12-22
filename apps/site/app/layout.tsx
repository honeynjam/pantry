import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SiteTheme } from "@/components/theme";
import { brandName, description } from "@/lib/content";
import { siteUrl } from "@/lib/site-url";
import { siteThemeScript } from "@/lib/theme";
import "./globals.css";

const title = `${brandName}: the issue tracker you share with your agents`;

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: brandName, title, description, url: "/" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfc" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0e0f" },
  ],
  colorScheme: "light dark",
};

/** The inline script sets the reader's theme before the first paint, so <html> can differ from the server's. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: siteThemeScript }} />
      </head>
      <body className="text-body">
        <SiteTheme>{children}</SiteTheme>
      </body>
    </html>
  );
}
