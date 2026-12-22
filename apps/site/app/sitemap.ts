import type { MetadataRoute } from "next";
import { DOC_PAGES, docHref } from "@/lib/docs/nav";
import { siteUrl } from "@/lib/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl.href, changeFrequency: "weekly", priority: 1 },
    ...DOC_PAGES.map((page) => ({
      url: new URL(docHref(page.slug), siteUrl).href,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
