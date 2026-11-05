"use client";

// Language switch for the global app chrome. Writes the NEXT_LOCALE cookie and
// re-renders the server tree; on the mirrored /en routes it also navigates,
// because the URL prefix outranks the cookie and the switch would otherwise
// appear to do nothing there.

import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { SUPPORTED_LOCALES, type SupportedLocale } from "@/lib/i18n";
import { localizedPathname } from "@/lib/localeResolution";
import { writeLocaleCookie } from "@/lib/clientLocale";

export default function LocaleSwitcher() {
  const t = useTranslations("common");
  const activeLocale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function selectLocale(locale: SupportedLocale) {
    if (locale === activeLocale) return;

    writeLocaleCookie(locale);
    const target = localizedPathname(pathname, locale);

    startTransition(() => {
      if (target !== pathname) {
        router.push(target);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div
      role="group"
      aria-label={t("localeSwitcherLabel")}
      className="inline-flex items-center rounded-full border border-line p-[3px] gap-[2px]"
    >
      {SUPPORTED_LOCALES.map((locale) => {
        const isActive = locale === activeLocale;
        return (
          <button
            key={locale}
            type="button"
            lang={locale}
            aria-current={isActive ? "true" : undefined}
            aria-label={locale === "en" ? t("switchToEnglish") : t("switchToJapanese")}
            disabled={isPending}
            onClick={() => selectLocale(locale)}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-1.5 text-xs font-bold uppercase tracking-[0.05em] transition-colors ${
              // ink-2, not ink-3: 12px text needs 4.5:1 on the paper header (UX-R01).
              isActive ? "bg-ink text-paper" : "text-ink-2 hover:text-ink"
            }`}
          >
            {locale}
          </button>
        );
      })}
    </div>
  );
}
