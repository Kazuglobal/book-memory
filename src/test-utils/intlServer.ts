// Server-side counterpart of test-utils/intl.tsx: a drop-in module mock for
// "next-intl/server", backed by the real shipped catalogs so tests assert the
// translations we actually ship, not fixtures.
//
// Usage in a test file (the factory must stay inline because vi.mock hoists):
//
//   vi.mock("next-intl/server", async () =>
//     (await import("@/test-utils/intlServer")).nextIntlServerMock()
//   );
//
// Drive the locale per test with setServerTestLocale("en"); reset it in
// afterEach with resetServerTestLocale().

import { createFormatter, createTranslator } from "use-intl";
import { DEFAULT_LOCALE, type SupportedLocale } from "@/lib/i18n";
import jaMessages from "@/messages/ja";
import enMessages from "@/messages/en";

/** Fixed zone so date output is deterministic across machines. */
const TEST_TIME_ZONE = "Asia/Tokyo";

const messagesByLocale: Record<SupportedLocale, typeof jaMessages> = {
  ja: jaMessages,
  en: enMessages,
};

let testLocale: SupportedLocale = DEFAULT_LOCALE;

export function setServerTestLocale(locale: SupportedLocale): void {
  testLocale = locale;
}

export function resetServerTestLocale(): void {
  testLocale = DEFAULT_LOCALE;
}

type GetTranslationsArg =
  | string
  | { locale?: SupportedLocale; namespace?: string };

export function nextIntlServerMock() {
  return {
    getLocale: async (): Promise<SupportedLocale> => testLocale,
    getMessages: async () => messagesByLocale[testLocale],
    getTimeZone: async (): Promise<string> => TEST_TIME_ZONE,
    getNow: async (): Promise<Date> => new Date(),
    getFormatter: async () =>
      createFormatter({ locale: testLocale, timeZone: TEST_TIME_ZONE }),
    getTranslations: async (arg?: GetTranslationsArg) => {
      const namespace = typeof arg === "string" ? arg : arg?.namespace;
      const locale =
        typeof arg === "object" && arg.locale ? arg.locale : testLocale;
      return createTranslator({
        locale,
        messages: messagesByLocale[locale],
        // The real API types the namespace against the catalog; tests reach
        // this through the (typed) mocked module, so a cast is safe here.
        namespace: namespace as never,
        timeZone: TEST_TIME_ZONE,
      });
    },
  };
}
