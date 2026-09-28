import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

// Only API and QA routes are blocked from crawling. Share / shelf / join pages
// stay crawlable on purpose: they carry noindex, and a URL blocked here could
// still be indexed from an external link (e.g. shared on social media) without
// the crawler ever seeing that noindex.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/qa/"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
