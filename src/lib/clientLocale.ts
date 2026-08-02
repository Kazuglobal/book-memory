// Client-side counterpart to the middleware's cookie stamping. Shared by the app
// chrome's LocaleSwitcher and the landing page's LangSwitch so both persist the
// choice the same way — the LP keeps its own React state for body copy, but the
// cookie is what carries the language into the funnel.

import { LOCALE_COOKIE_MAX_AGE, LOCALE_COOKIE_NAME } from "./localeResolution";
import type { SupportedLocale } from "./i18n";

export function writeLocaleCookie(locale: SupportedLocale): void {
  if (typeof document === "undefined") return;

  const attributes = [
    `${LOCALE_COOKIE_NAME}=${locale}`,
    "path=/",
    `max-age=${LOCALE_COOKIE_MAX_AGE}`,
    "samesite=lax",
    // Mirrors the middleware, which sets `secure` only for production-like
    // deployments — a secure cookie would be dropped over plain-http localhost.
    ...(typeof location !== "undefined" && location.protocol === "https:" ? ["secure"] : []),
  ];

  document.cookie = attributes.join("; ");
}
