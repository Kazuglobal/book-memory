"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { errorDigest } from "@/lib/errorDigest";
import { localizedPathname } from "@/lib/localeResolution";
import type { SupportedLocale } from "@/lib/i18n";

// Route error boundary (UX-03). Without it an unexpected server or render
// error fell through to Next's unstyled default page with no way back.
// Errors from Server Components arrive with their message stripped and only a
// digest that matches the server log, so the digest is what we show.
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const t = useTranslations("errorPage");
  const locale = useLocale() as SupportedLocale;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const digest = errorDigest(error);

  // The page content was replaced: put keyboard and screen-reader users at
  // the explanation instead of leaving focus on a control that no longer exists.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
      <h1 ref={headingRef} tabIndex={-1} className="app-display text-2xl text-ink outline-none">
        {t("title")}
      </h1>
      <p className="text-sm text-ink-2 leading-relaxed max-w-md">{t("description")}</p>
      {digest && <p className="text-xs text-ink-2">{t("reference", { digest })}</p>}
      <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
        <button type="button" onClick={() => retry()} className="btn-primary">
          {t("retry")}
        </button>
        <Link href="/library" className="btn-secondary">
          {t("library")}
        </Link>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-5">
        <Link
          href={localizedPathname("/", locale)}
          className="inline-flex min-h-11 items-center underline text-sm text-ink-2"
        >
          {t("home")}
        </Link>
        <Link
          href={localizedPathname("/support", locale)}
          className="inline-flex min-h-11 items-center underline text-sm text-ink-2"
        >
          {t("support")}
        </Link>
      </div>
    </div>
  );
}
