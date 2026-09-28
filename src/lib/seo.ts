import type { Metadata } from "next";

// Search-engine surface of the site (rename queue 2026-09-28, S-1〜S-3).
//
// The root layout is noindex by default: most routes are per-visitor (library,
// books, interview, checkout, recovery) or share-by-URL (share, shelf, join)
// and must never be indexed. Only the pages listed here opt in, each with its
// own canonical and ja/en hreflang. The same list drives /sitemap.xml, so a
// public page cannot be indexable without also being in the sitemap.

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://omoidana.com";

export interface PublicPage {
  ja: string;
  en?: string;
}

export const PUBLIC_PAGES: readonly PublicPage[] = [
  { ja: "/", en: "/en" },
  { ja: "/shelf/new" },
  { ja: "/legal", en: "/en/legal" },
  { ja: "/legal/privacy", en: "/en/legal/privacy" },
  { ja: "/legal/terms", en: "/en/legal/terms" },
  { ja: "/support", en: "/en/support" },
];

// Same content served at a second URL (the checkout screen links /legal/tokusho).
// They point their canonical at the original and stay out of the sitemap.
const DUPLICATE_OF: Readonly<Record<string, string>> = {
  "/legal/tokusho": "/legal",
  "/en/legal/tokusho": "/en/legal",
};

const INDEXABLE = { index: true, follow: true } as const;
export const NOT_INDEXABLE = { index: false, follow: false } as const;

function findPublicPage(path: string): PublicPage {
  const page = PUBLIC_PAGES.find((entry) => entry.ja === path || entry.en === path);
  if (!page) {
    throw new Error(`${path} is not a public page; add it to PUBLIC_PAGES first`);
  }
  return page;
}

export function hreflangLanguages(page: PublicPage): Record<string, string> {
  return page.en
    ? { ja: page.ja, en: page.en, "x-default": page.ja }
    : { ja: page.ja };
}

/** robots + canonical + hreflang for an indexable page (or one of its duplicates). */
export function publicPageMetadata(path: string): Pick<Metadata, "alternates" | "robots"> {
  const canonical = DUPLICATE_OF[path] ?? path;
  return {
    alternates: {
      canonical,
      languages: hreflangLanguages(findPublicPage(canonical)),
    },
    robots: INDEXABLE,
  };
}

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).toString();
}
