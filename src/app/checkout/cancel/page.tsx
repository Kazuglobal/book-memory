import Link from "next/link";
import { getTranslations } from "next-intl/server";

// Fallback screen for an interrupted Stripe Checkout. The live cancel_url sends
// users straight back to /plan-select or /book, so this page is a safety net —
// it must not depend on router.back(), which lands on Stripe's history entry
// (an unstable dead-end). Offer explicit, always-valid destinations instead.
export default async function CheckoutCancelPage() {
  const t = await getTranslations("checkout.cancel");

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
      <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-paper-deep text-ink-3">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 12a9 9 0 1 0 9-9" /><polyline points="3 4 3 12 11 12" />
        </svg>
      </span>
      <h1 className="app-display text-2xl text-ink">{t("title")}</h1>
      <p className="text-sm text-ink-2 leading-relaxed max-w-sm">
        {t("description")}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
        <Link href="/library" className="btn-primary">
          {t("openLibrary")}
        </Link>
        <Link href="/" className="inline-flex min-h-11 items-center underline text-sm text-ink-2">
          {t("backToTop")}
        </Link>
      </div>
    </div>
  );
}
