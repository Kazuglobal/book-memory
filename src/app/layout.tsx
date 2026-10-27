import type { Metadata } from "next";
import localFont from "next/font/local";
import { Zen_Kaku_Gothic_New, Zen_Old_Mincho } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { getLegalDisclosure } from "@/lib/appConfig";
import { localizedPathname } from "@/lib/localeResolution";
import LocaleSwitcher from "@/components/LocaleSwitcher";
import { NOT_INDEXABLE, SITE_URL } from "@/lib/seo";
import "./globals.css";

const siteSans = localFont({
  src: [
    {
      path: "./fonts/GeistVF.woff",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-noto-sans-jp",
});

const zenKaku = Zen_Kaku_Gothic_New({
  weight: ["300", "400", "500", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-zen-kaku-gothic",
});

const zenOldMincho = Zen_Old_Mincho({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-zen-old-mincho",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  const title = t("title");
  const description = t("description");

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: title,
      template: t("titleTemplate"),
    },
    description,
    applicationName: t("applicationName"),
    keywords: t.raw("keywords") as string[],
    openGraph: {
      type: "website",
      locale: t("ogLocale"),
      url: SITE_URL,
      siteName: t("applicationName"),
      title,
      description,
      // The image is a 1424x752 JPEG; it used to be served as /og.png and
      // declared 1200x630, so crawlers saw a type and size that did not match.
      images: [
        {
          url: "/og.jpg",
          type: "image/jpeg",
          width: 1424,
          height: 752,
          alt: t("ogImageAlt"),
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/og.jpg"],
    },
    // noindex by default; public pages opt in with their own canonical and
    // hreflang via publicPageMetadata() (lib/seo.ts). A canonical here would be
    // inherited by every page and mark them all as duplicates of the top page.
    robots: NOT_INDEXABLE,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const legalDisclosure = getLegalDisclosure();
  const locale = await getLocale();
  const t = await getTranslations("nav");
  const tCommon = await getTranslations("common");
  // The errors namespace is API-only (read via apiErrorText, never rendered on
  // the client). Left implicit, the provider would inherit the full catalog and
  // serialize the entire API error dictionary — operator-facing diagnostics
  // included — into every page's payload.
  const { errors: _apiOnlyErrors, ...clientMessages } = await getMessages();

  return (
    <html
      lang={locale}
      className={`${siteSans.variable} ${zenKaku.variable} ${zenOldMincho.variable}`}
    >
      <body className="font-sans antialiased bg-paper text-ink min-h-screen">
        <NextIntlClientProvider messages={clientMessages}>
          {/* Lets keyboard users jump past the header on every page (UX-12). */}
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-4 focus:py-3 focus:text-sm focus:font-bold focus:text-paper"
          >
            {t("skipToContent")}
          </a>
          <header className="sticky top-0 z-50 header-glass">
            <div className="app-header__inner max-w-6xl mx-auto px-5 py-3 flex items-center justify-between gap-4">
              <a href={localizedPathname("/", locale)} className="app-header__brand flex min-h-11 items-center gap-2.5">
                <span
                  aria-hidden
                  className="inline-flex items-center justify-center w-8 h-8 rounded-[9px] bg-ink text-paper"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
                  </svg>
                </span>
                <span className="app-header__brand-text app-display text-[17px] text-ink tracking-[0.06em]">
                  {t("brand")}
                </span>
              </a>
              <div className="app-header__nav flex items-center gap-1.5">
                <a
                  href="/library"
                  aria-label={tCommon("myLibrary")}
                  className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 text-sm font-bold text-ink-2 hover:text-ink transition-colors px-3 py-2 rounded-full"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
                  </svg>
                  <span className="app-header__library-label">{tCommon("myLibrary")}</span>
                </a>
                <a
                  href="/shelf/new"
                  className="hidden min-h-11 sm:inline-flex items-center justify-center rounded-full bg-ink px-5 py-2 text-sm font-bold text-white transition-colors duration-200 hover:bg-accent-deep"
                >
                  {t("createShelf")}
                </a>
                <LocaleSwitcher />
              </div>
            </div>
          </header>
          <main id="main" tabIndex={-1} className="app-main max-w-3xl mx-auto px-4 py-8 outline-none">
            {children}
          </main>
          <footer className="mt-20 border-t border-line">
            <div className="max-w-6xl mx-auto px-5 py-10 flex flex-col gap-6 sm:flex-row sm:justify-between sm:items-start">
              <div className="flex flex-col gap-1.5">
                <p className="app-display text-[15px] text-ink tracking-[0.06em]">{t("brand")}</p>
                <p className="text-xs text-ink-2">{t("footer.tagline")}</p>
              </div>
              <nav
                aria-label={t("footer.menuLabel")}
                className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-2"
              >
                <a
                  href={localizedPathname("/legal", locale)}
                  className="inline-flex min-h-11 items-center sm:min-h-6 hover:text-ink underline-offset-4 hover:underline transition-colors"
                >
                  {t("footer.legal")}
                </a>
                <a
                  href={localizedPathname("/legal/terms", locale)}
                  className="inline-flex min-h-11 items-center sm:min-h-6 hover:text-ink underline-offset-4 hover:underline transition-colors"
                >
                  {t("footer.terms")}
                </a>
                <a
                  href={localizedPathname("/legal/privacy", locale)}
                  className="inline-flex min-h-11 items-center sm:min-h-6 hover:text-ink underline-offset-4 hover:underline transition-colors"
                >
                  {t("footer.privacy")}
                </a>
                <a
                  href={`mailto:${legalDisclosure.contactEmail}`}
                  className="inline-flex min-h-11 items-center sm:min-h-6 hover:text-ink underline-offset-4 hover:underline transition-colors"
                >
                  {t("footer.contact")}
                </a>
                <a
                  href={localizedPathname("/support", locale)}
                  className="inline-flex min-h-11 items-center sm:min-h-6 hover:text-ink underline-offset-4 hover:underline transition-colors"
                >
                  {t("footer.support")}
                </a>
                <a
                  href="/library"
                  className="inline-flex min-h-11 items-center sm:min-h-6 hover:text-ink underline-offset-4 hover:underline transition-colors"
                >
                  {tCommon("myLibrary")}
                </a>
              </nav>
            </div>
            <div className="max-w-6xl mx-auto px-5 pb-8">
              <p className="text-xs text-ink-2">
                {t("footer.copyright", { year: String(new Date().getFullYear()) })}
              </p>
            </div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
