"use client";

import { useLocale, useTranslations } from "next-intl";
import type { SupportedLocale } from "@/lib/i18n";
import { localizedPathname } from "@/lib/localeResolution";

// Required before creating a shelf or joining one: the terms (18+ only, no
// minors even with guardian consent) must be agreed before any input is sent.
export default function TermsAgeConsent({
  id,
  checked,
  onChange,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const t = useTranslations("common.legal");
  const locale = useLocale() as SupportedLocale;

  return (
    <label
      htmlFor={id}
      className="flex min-h-11 items-start gap-2 text-sm text-ink cursor-pointer"
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 accent-[#c0704f]"
      />
      <span>
        {t.rich("termsAgeConsent", {
          termsLink: (chunks) => (
            <a
              href={localizedPathname("/legal/terms", locale)}
              className="underline"
              target="_blank"
              rel="noreferrer"
            >
              {chunks}
            </a>
          ),
        })}
      </span>
    </label>
  );
}
