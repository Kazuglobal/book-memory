// Test helpers for components that read translations.
//
// Client components calling `useTranslations` throw without a surrounding
// provider, so every component test touched by the i18n migration renders
// through one of these. The default locale is "ja" and the ja catalog holds the
// exact strings the UI shipped with, so existing Japanese assertions keep
// passing unchanged — the migration diff stays in the components.

import type { ReactElement, ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SupportedLocale } from "@/lib/i18n";
import jaMessages from "@/messages/ja.json";
import enMessages from "@/messages/en.json";

const messagesByLocale = {
  ja: jaMessages,
  en: enMessages,
} as const;

export interface IntlWrapperOptions {
  locale?: SupportedLocale;
  /** Fixed time zone so date formatting is deterministic across machines. */
  timeZone?: string;
}

export function withIntl(
  ui: ReactNode,
  { locale = "ja", timeZone = "Asia/Tokyo" }: IntlWrapperOptions = {}
): ReactElement {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messagesByLocale[locale]}
      timeZone={timeZone}
    >
      {ui}
    </NextIntlClientProvider>
  );
}

/** Testing Library `render` with the intl provider already in place. */
export function renderWithIntl(
  ui: ReactElement,
  { locale, timeZone, ...renderOptions }: IntlWrapperOptions & RenderOptions = {}
): RenderResult {
  return render(withIntl(ui, { locale, timeZone }), renderOptions);
}

/** Markup-only variant for the tests that assert on `renderToStaticMarkup`. */
export function renderMarkupWithIntl(
  ui: ReactNode,
  options: IntlWrapperOptions = {}
): string {
  return renderToStaticMarkup(withIntl(ui, options));
}
