import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { localizedPathname } from "@/lib/localeResolution";
import { isSupportedLocale, DEFAULT_LOCALE } from "@/lib/i18n";

// Global 404 boundary. Also catches every notFound() thrown by the owner-gated
// pages (/interview, /style-select, /plan-select, /book, /generate) when the
// ownership cookie is missing — e.g. a purchaser opening their book on a second
// device or after clearing cookies. Without this, those hit Next's bare default
// 404 with no explanation and no path back to their books, so the copy leads
// with the recovery route.
export default async function NotFound() {
  const t = await getTranslations("notFound");
  const requestLocale = await getLocale();
  const locale = isSupportedLocale(requestLocale) ? requestLocale : DEFAULT_LOCALE;

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
      <span
        className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-paper-deep text-ink-3"
        aria-hidden
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </svg>
      </span>

      <h1 className="app-display text-2xl text-ink">{t("title")}</h1>

      <p className="text-sm text-ink-2 leading-relaxed max-w-md">
        {t.rich("description", { br: () => <br /> })}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
        <Link href="/library" className="btn-primary">
          {t("openLibrary")}
        </Link>
        <Link href="/recover" className="inline-flex min-h-11 items-center underline text-sm text-ink-2">
          {t("recoverBooks")}
        </Link>
      </div>

      <Link
        href={localizedPathname("/", locale)}
        className="inline-flex min-h-11 items-center underline text-sm text-ink-2"
      >
        {t("backToTop")}
      </Link>
    </div>
  );
}
