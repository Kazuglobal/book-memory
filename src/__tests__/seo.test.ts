// Rename queue 2026-09-28, S-1〜S-3: search-engine surface.
import type { Metadata } from "next";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PUBLIC_PAGES, publicPageMetadata } from "@/lib/seo";

vi.mock("next/font/local", () => ({
  default: () => ({ variable: "--font-local" }),
}));
vi.mock("next/font/google", () => ({
  Zen_Kaku_Gothic_New: () => ({ variable: "--font-zen-kaku" }),
  Zen_Old_Mincho: () => ({ variable: "--font-zen-mincho" }),
}));

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

// Route path → page module, for every page listed as public.
const PAGE_MODULES: Record<string, () => Promise<unknown>> = {
  "/": () => import("@/app/page"),
  "/en": () => import("@/app/en/page"),
  "/shelf/new": () => import("@/app/shelf/new/page"),
  "/legal": () => import("@/app/legal/page"),
  "/en/legal": () => import("@/app/en/legal/page"),
  "/legal/privacy": () => import("@/app/legal/privacy/page"),
  "/en/legal/privacy": () => import("@/app/en/legal/privacy/page"),
  "/legal/terms": () => import("@/app/legal/terms/page"),
  "/en/legal/terms": () => import("@/app/en/legal/terms/page"),
  "/support": () => import("@/app/support/page"),
  "/en/support": () => import("@/app/en/support/page"),
};

const publicPaths = PUBLIC_PAGES.flatMap((page) => [page.ja, page.en]).filter(
  (path): path is string => Boolean(path)
);

describe("root layout", () => {
  it("is noindex by default and declares no canonical every page would inherit", async () => {
    const { generateMetadata } = await import("@/app/layout");
    const metadata = await generateMetadata();

    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.alternates).toBeUndefined();
    expect(String(metadata.metadataBase)).toBe("https://omoidana.com/");
  });
});

describe("public pages", () => {
  type PageMetadataModule = {
    metadata?: Metadata;
    generateMetadata?: () => Promise<Metadata>;
  };
  const loadedModules = new Map<string, PageMetadataModule>();

  // Preload once so heavy client trees (e.g. /shelf/new) do not time out
  // individual tests under high CPU load (AUDIT_REPORT_2026-10-27 §5).
  beforeAll(async () => {
    for (const path of publicPaths) {
      const loader = PAGE_MODULES[path];
      if (loader) {
        loadedModules.set(path, (await loader()) as PageMetadataModule);
      }
    }
  }, 30_000);

  it("has a page module for every public path", () => {
    expect(Object.keys(PAGE_MODULES).sort()).toEqual([...publicPaths].sort());
  });

  it.each(publicPaths)("%s is indexable with its own canonical", async (path) => {
    const mod = loadedModules.get(path)!;
    const metadata = mod.metadata ?? (await mod.generateMetadata?.());

    expect(metadata).toMatchObject({
      robots: { index: true, follow: true },
      alternates: { canonical: path },
    });
  });

  it("pairs ja and en pages with hreflang and an x-default", () => {
    expect(publicPageMetadata("/en/legal/privacy").alternates).toEqual({
      canonical: "/en/legal/privacy",
      languages: { ja: "/legal/privacy", en: "/en/legal/privacy", "x-default": "/legal/privacy" },
    });
    expect(publicPageMetadata("/shelf/new").alternates).toEqual({
      canonical: "/shelf/new",
      languages: { ja: "/shelf/new" },
    });
  });

  it("points duplicate URLs at the original page", () => {
    expect(publicPageMetadata("/legal/tokusho").alternates?.canonical).toBe("/legal");
    expect(publicPageMetadata("/en/legal/tokusho").alternates?.canonical).toBe("/en/legal");
  });

  it("refuses to mark an unlisted page indexable", () => {
    expect(() => publicPageMetadata("/library")).toThrow(/not a public page/);
  });
});

describe("/shelf/new title (S-4)", () => {
  it("has its own keyword-bearing title and description", async () => {
    const { generateMetadata } = await import("@/app/shelf/new/page");
    const metadata = await generateMetadata();

    expect(metadata.title).toBe("同窓会の本棚を無料でつくる");
    expect(metadata.description).toContain("同窓会");
    expect(metadata.description).toContain("絵本");
  });
});

describe("robots.txt", () => {
  it("blocks only API and QA routes and points at the sitemap", async () => {
    const robots = (await import("@/app/robots")).default();

    expect(robots).toEqual({
      rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/qa/"] },
      sitemap: "https://omoidana.com/sitemap.xml",
    });
  });
});

describe("sitemap.xml", () => {
  it("lists every public page (no duplicates, no private pages) with absolute hreflang", async () => {
    const entries = (await import("@/app/sitemap")).default();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toEqual(publicPaths.map((path) => new URL(path, "https://omoidana.com").toString()));
    expect(urls.some((url) => /tokusho|library|share|join|book\//.test(url))).toBe(false);
    expect(entries.find((entry) => entry.url === "https://omoidana.com/en")).toMatchObject({
      priority: 1,
      alternates: {
        languages: {
          ja: "https://omoidana.com/",
          en: "https://omoidana.com/en",
          "x-default": "https://omoidana.com/",
        },
      },
    });
  });
});
