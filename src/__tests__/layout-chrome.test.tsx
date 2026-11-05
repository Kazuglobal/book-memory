// Phase A acceptance: the global chrome (header + footer + <html lang>) renders
// in the locale next-intl resolved, and its legal/support links point at the
// matching localized routes.

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "use-intl";
import type { SupportedLocale } from "@/lib/i18n";
import jaMessages from "@/messages/ja";
import enMessages from "@/messages/en";

// Typed against the Japanese catalog as the reference shape; i18n.test.ts is
// what guarantees the English one has the same keys.
const messagesByLocale: Record<SupportedLocale, typeof jaMessages> = {
  ja: jaMessages,
  en: enMessages,
};

type LayoutNamespace = "meta" | "nav" | "common";

const mocks = vi.hoisted(() => ({
  locale: { current: "ja" as "ja" | "en" },
}));

// next/font requires the Next build pipeline; only the CSS variable matters here.
vi.mock("next/font/local", () => ({
  default: () => ({ variable: "--font-local" }),
}));
vi.mock("next/font/google", () => ({
  Zen_Kaku_Gothic_New: () => ({ variable: "--font-zen-kaku" }),
  Zen_Old_Mincho: () => ({ variable: "--font-zen-mincho" }),
}));

vi.mock("@/lib/appConfig", () => ({
  getLegalDisclosure: () => ({ contactEmail: "support@example.test" }),
}));

// A client component: its next/navigation hooks have no router here.
vi.mock("@/components/LocaleSwitcher", () => ({
  default: () => React.createElement("div", { "data-testid": "locale-switcher" }),
}));

vi.mock("next-intl", () => ({
  NextIntlClientProvider: ({ children }: { children: React.ReactNode }) => children,
}));

// Real catalogs behind the mocked server API, so this asserts the shipped
// translations rather than fixtures.
vi.mock("next-intl/server", () => ({
  getLocale: async () => mocks.locale.current,
  getMessages: async () => messagesByLocale[mocks.locale.current],
  getTranslations: async (namespace: LayoutNamespace) =>
    createTranslator({
      locale: mocks.locale.current,
      messages: messagesByLocale[mocks.locale.current],
      namespace,
    }),
}));

async function renderChrome(locale: SupportedLocale): Promise<string> {
  mocks.locale.current = locale;
  const { default: RootLayout } = await import("@/app/layout");
  const tree = await RootLayout({
    children: React.createElement("main", null, "content"),
  });
  return renderToStaticMarkup(tree);
}

describe("global app chrome", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("renders Japanese chrome and unprefixed legal routes", async () => {
    const markup = await renderChrome("ja");

    expect(markup).toContain('lang="ja"');
    expect(markup).toContain("おもいだな");
    expect(markup).toContain("マイライブラリ");
    expect(markup).toContain("本棚をつくる");
    expect(markup).toContain("特定商取引法に基づく表記");
    expect(markup).toContain('href="/legal"');
    expect(markup).toContain('href="/legal/privacy"');
    expect(markup).toContain('href="/support"');
    expect(markup).not.toContain('href="/en/');
  });

  it("renders English chrome and the mirrored /en legal routes", async () => {
    const markup = await renderChrome("en");

    expect(markup).toContain('lang="en"');
    expect(markup).toContain("Omoidana");
    expect(markup).toContain("My library");
    expect(markup).toContain("Create a shelf");
    expect(markup).toContain("Legal Disclosure");
    expect(markup).toContain('href="/en/legal"');
    expect(markup).toContain('href="/en/legal/privacy"');
    expect(markup).toContain('href="/en/support"');

    // The funnel has no /en routes — these must stay unprefixed or they 404.
    expect(markup).toContain('href="/shelf/new"');
    expect(markup).toContain('href="/library"');

    // The regression this whole phase exists to prevent.
    expect(markup).not.toContain("マイライブラリ");
    expect(markup).not.toContain("本棚をつくる");
  });

  it("keeps the language switch reachable from every screen", async () => {
    expect(await renderChrome("en")).toContain('data-testid="locale-switcher"');
  });

  // UX-12: keyboard users had to tab through the whole header on every page.
  it("starts with a skip link to the main content", async () => {
    const ja = await renderChrome("ja");
    expect(ja).toMatch(/<body[^>]*><a href="#main"[^>]*>本文へスキップ<\/a>/);
    expect(ja).toMatch(/<main[^>]*id="main"/);
    expect(await renderChrome("en")).toContain(">Skip to main content</a>");
  });

  // UX-13 / UX-R01: footer text was ink-3 (about 3.9:1 at 12px).
  it("draws the footer links in a readable colour", async () => {
    const markup = await renderChrome("ja");
    const footer = markup.slice(markup.indexOf("<footer"));
    expect(footer).not.toContain("text-ink-3");
  });

  // UX sweep after-run: on desktop the footer links collapsed to 16px tall.
  it("keeps every footer link at least 24px tall on desktop and 44px on phones", async () => {
    const markup = await renderChrome("ja");
    const footer = markup.slice(markup.indexOf("<footer"));
    const links = footer.match(/<a [^>]*>/g) ?? [];
    expect(links.length).toBeGreaterThanOrEqual(6);
    for (const link of links) {
      expect(link).toContain("min-h-11");
      expect(link).toContain("sm:min-h-6");
    }
    expect(footer).not.toContain("sm:min-h-0");
  });

  it("localizes document metadata", async () => {
    mocks.locale.current = "en";
    const { generateMetadata } = await import("@/app/layout");
    const metadata = await generateMetadata();

    expect(metadata.title).toMatchObject({
      default: "Omoidana — Turn reunion memories into picture books",
    });
    expect(metadata.openGraph?.locale).toBe("en_US");
    expect(metadata.keywords).toContain("reunion");
  });
});
