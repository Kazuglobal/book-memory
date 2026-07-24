// Narrows next-intl's ambient types to this app: `getLocale()` / `useLocale()`
// return SupportedLocale instead of `string`, and translation keys are checked
// against the Japanese catalog (the reference locale — i18n.test.ts asserts the
// English one has exactly the same keys).

import type { SupportedLocale } from "@/lib/i18n";
import type jaMessages from "@/messages/ja.json";

declare module "next-intl" {
  interface AppConfig {
    Locale: SupportedLocale;
    Messages: typeof jaMessages;
  }
}
