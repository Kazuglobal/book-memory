"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { SupportedLocale } from "@/lib/i18n";
import { localizedPathname } from "@/lib/localeResolution";

// Shown next to every button that starts a Stripe checkout (plan select,
// regenerate, shelf pack). The terms bind purchases only if they are
// presented before the contract (Civil Code art. 548-2), so the agreement
// line and the tokusho link live together in one place.
export default function PurchaseLegalNotice({
  align = "center",
  className = "",
}: {
  align?: "center" | "left";
  className?: string;
}) {
  const t = useTranslations("common.legal");
  const locale = useLocale() as SupportedLocale;
  // Links inside the agreement sentence stay inline (WCAG 2.5.8 exempts them);
  // the tokusho link stands alone on its line, so it gets a full tap target.
  const link = (path: string, className = "underline") => {
    const LegalLink = (chunks: ReactNode) => (
      <a
        href={localizedPathname(path, locale)}
        className={className}
        target="_blank"
        rel="noreferrer"
      >
        {chunks}
      </a>
    );
    return LegalLink;
  };

  return (
    <div
      className={`space-y-1 text-xs text-ink-2 ${align === "center" ? "text-center" : "text-left"} ${className}`}
    >
      <p>
        {t.rich("purchaseAgreement", {
          termsLink: link("/legal/terms"),
          privacyLink: link("/legal/privacy"),
        })}
      </p>
      <p>{link("/legal/tokusho", "inline-flex min-h-11 items-center underline")(t("tokusho"))}</p>
    </div>
  );
}
