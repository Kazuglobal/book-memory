import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { getBaseUrl } from "@/lib/appConfig";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import {
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_COOKIE_NAME,
} from "@/lib/localeResolution";
import type { SupportedLocale } from "@/lib/i18n";
import {
  buildRecoveryEmail,
  findRecoverableBooks,
  getRecoveryRecipientKey,
  issueRecoveryToken,
  normalizeRecoveryEmail,
  verifyRecoveryToken,
} from "@/lib/bookRecovery";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { checkBookRecoveryRateLimit, checkRecoveryEmailSendRateLimit, getClientKey } from "@/lib/rateLimit";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";

// Audit H-1: magic-link recovery for purchased books.
// POST { email } — sends a recovery link to the Stripe Checkout email.
//   Always responds success (no account enumeration); the mail is only sent
//   when paid books actually exist for that address.
// GET ?token=...  — verifies the link, re-issues the owner cookies for every
//   recoverable book, then redirects to /library.

const MAX_EMAIL_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function recoveryRedirect(url: string, locale?: SupportedLocale) {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  if (locale) {
    response.cookies.set(LOCALE_COOKIE_NAME, locale, {
      path: "/",
      maxAge: LOCALE_COOKIE_MAX_AGE,
      sameSite: "lax",
      httpOnly: false,
      secure: new URL(url).protocol === "https:",
    });
  }
  return response;
}

export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const rateLimit = await checkBookRecoveryRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.tooManyRequests") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    if (!isEmailConfigured()) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "recover.unavailable") },
        { status: 503 }
      );
    }

    const body = await readJsonObject(request, 8 * 1024);
    const rawEmail = typeof body.email === "string" ? body.email.trim() : "";

    if (
      !rawEmail ||
      rawEmail.length > MAX_EMAIL_LENGTH ||
      !EMAIL_PATTERN.test(rawEmail)
    ) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "recover.invalidEmail") },
        { status: 400 }
      );
    }

    const email = normalizeRecoveryEmail(rawEmail);
    const books = await findRecoverableBooks(email);

    if (books.length > 0 && (await checkRecoveryEmailSendRateLimit(getRecoveryRecipientKey(email)))) {
      const token = await issueRecoveryToken(email, locale);
      const recoveryUrl = `${getBaseUrl(request.url)}/api/books/recover?token=${encodeURIComponent(token)}`;
      const mail = buildRecoveryEmail({ recoveryUrl }, locale);

      try {
        await sendEmail({ to: email, subject: mail.subject, text: mail.text });
      } catch (error) {
        console.error("[ALERT][book_recovery_email_failed] Failed to send recovery email", error);
        // Keep delivery failures indistinguishable from a non-matching email.
        // The operational alert is sufficient; exposing 502 would turn this
        // endpoint into a purchaser-enumeration oracle during outages.
      }
    }

    // Same response whether or not books were found — prevents using this
    // endpoint to probe which email addresses have purchased books.
    return NextResponse.json({
      success: true,
      data: {
        message: apiErrorText(locale, "recover.emailSentIfFound"),
      },
    });
  } catch (error) {
    return internalServerError(error, "api.books.recover.POST", locale);
  }
}

export async function GET(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const baseUrl = getBaseUrl(request.url);
    const rateLimit = await checkBookRecoveryRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      // This is a link opened from an email: answer with a page, not JSON.
      // The token is untouched, so the same link works after the wait.
      const response = recoveryRedirect(`${baseUrl}/recover?error=busy`);
      response.headers.set("Retry-After", String(rateLimit.retryAfterSeconds));
      return response;
    }

    const token = new URL(request.url).searchParams.get("token") ?? "";
    const verified = token ? verifyRecoveryToken(token) : null;

    if (!verified) {
      return recoveryRedirect(`${baseUrl}/recover?error=invalid`);
    }

    const books = await findRecoverableBooks(verified.email);

    if (books.length === 0) {
      return recoveryRedirect(
        `${baseUrl}/recover?error=notfound`,
        verified.locale
      );
    }

    return recoveryRedirect(
      `${baseUrl}/recover/confirm?token=${encodeURIComponent(token)}`,
      verified.locale
    );
  } catch (error) {
    return internalServerError(error, "api.books.recover.GET", locale);
  }
}
