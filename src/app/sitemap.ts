import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, absoluteUrl, hreflangLanguages } from "@/lib/seo";

// Every indexable page, ja and en, each listing its language alternates.
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.flatMap((page) => {
    const languages = Object.fromEntries(
      Object.entries(hreflangLanguages(page)).map(([lang, path]) => [lang, absoluteUrl(path)])
    );
    return [page.ja, page.en]
      .filter((path): path is string => Boolean(path))
      .map((path) => ({
        url: absoluteUrl(path),
        changeFrequency: "monthly" as const,
        priority: path === "/" || path === "/en" ? 1 : 0.5,
        alternates: { languages },
      }));
  });
}
