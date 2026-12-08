import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { FREE_BOOK_PLACEHOLDER_EMAIL, FREE_PLAN_KEY } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  pickText,
  type LocalizedText,
  type SupportedLocale,
} from "@/lib/i18n";

// Audit H-1: books were reachable only through the HMAC owner cookie — clearing
// cookies or switching devices permanently lost paid books. This module backs a
// magic-link recovery flow: the email entered at Stripe Checkout
// (Payment.email) receives a short-lived signed token; redeeming it re-issues
// the owner cookies for every book bought with that email.

const RECOVERY_TOKEN_TTL_MS = 30 * 60 * 1000;

type RecoveryPayload = {
  v: 2;
  jti: string;
  email: string;
  exp: number;
  locale?: SupportedLocale;
};

type VerifiedRecoveryPayload = Omit<RecoveryPayload, "locale"> & {
  locale: SupportedLocale;
  jtiHash: string;
};

function isProductionLike(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  );
}

function getRecoverySecret(): string {
  const configured =
    process.env.BOOK_RECOVERY_SECRET?.trim() ||
    process.env.BOOK_OWNER_SECRET?.trim();

  if (configured) {
    return configured;
  }

  const isLocalDevOrTest =
    process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";

  if (!isProductionLike() && isLocalDevOrTest) {
    return "dev-book-recovery-secret";
  }

  throw new Error("Missing required environment variable: BOOK_OWNER_SECRET");
}

function signPayload(encodedPayload: string): string {
  return createHmac("sha256", getRecoverySecret())
    .update(`recover:${encodedPayload}`)
    .digest("base64url");
}

export function normalizeRecoveryEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getRecoveryRecipientKey(email: string): string {
  return createHmac("sha256", getRecoverySecret())
    .update(`recovery-rate-limit:${normalizeRecoveryEmail(email)}`)
    .digest("hex");
}

export function createRecoveryToken(
  email: string,
  now = Date.now(),
  locale: SupportedLocale = DEFAULT_LOCALE
): string {
  const payload: RecoveryPayload = {
    v: 2,
    jti: randomBytes(16).toString("base64url"),
    email: normalizeRecoveryEmail(email),
    exp: now + RECOVERY_TOKEN_TTL_MS,
    locale,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encodedPayload}.${signPayload(encodedPayload)}`;
}

function hashJti(jti: string): string {
  return createHash("sha256").update(`recover-jti:${jti}`).digest("hex");
}

function parseVerifiedPayload(
  token: string,
  now = Date.now()
): VerifiedRecoveryPayload | null {
  const separatorIndex = token.lastIndexOf(".");
  if (separatorIndex <= 0) return null;

  const encodedPayload = token.slice(0, separatorIndex);
  const signature = token.slice(separatorIndex + 1);
  const expected = signPayload(encodedPayload);
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);
  if (
    expectedBuffer.length !== actualBuffer.length ||
    !timingSafeEqual(expectedBuffer, actualBuffer)
  ) {
    return null;
  }

  let payload: RecoveryPayload;
  try {
    payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as RecoveryPayload;
  } catch {
    return null;
  }

  if (
    payload.v !== 2 ||
    typeof payload.jti !== "string" ||
    payload.jti.length < 16 ||
    typeof payload.email !== "string" ||
    typeof payload.exp !== "number" ||
    payload.exp < now
  ) {
    return null;
  }

  const locale =
    payload.locale === undefined
      ? DEFAULT_LOCALE
      : isSupportedLocale(payload.locale)
        ? payload.locale
        : null;
  if (locale === null) return null;

  return { ...payload, locale, jtiHash: hashJti(payload.jti) };
}

export async function issueRecoveryToken(
  email: string,
  locale: SupportedLocale = DEFAULT_LOCALE
): Promise<string> {
  const token = createRecoveryToken(email, Date.now(), locale);
  const payload = parseVerifiedPayload(token);
  if (!payload) throw new Error("Failed to create recovery token");

  await prisma.recoveryToken.create({
    data: {
      jtiHash: payload.jtiHash,
      email: payload.email,
      expiresAt: new Date(payload.exp),
    },
  });

  return token;
}

export async function consumeRecoveryToken(
  token: string
): Promise<{ email: string; locale: SupportedLocale } | null> {
  const payload = parseVerifiedPayload(token);
  if (!payload) return null;

  const result = await prisma.recoveryToken.updateMany({
    where: {
      jtiHash: payload.jtiHash,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: { consumedAt: new Date() },
  });

  return result.count === 1
    ? { email: payload.email, locale: payload.locale }
    : null;
}

export function verifyRecoveryToken(
  token: string,
  now = Date.now()
): { email: string; locale: SupportedLocale } | null {
  const payload = parseVerifiedPayload(token, now);
  return payload ? { email: payload.email, locale: payload.locale } : null;
}

export type RecoverableBook = {
  id: string;
  ownerTokenSalt: string;
};

export async function findRecoverableBooks(
  email: string
): Promise<RecoverableBook[]> {
  const normalizedEmail = normalizeRecoveryEmail(email);
  if (normalizedEmail === FREE_BOOK_PLACEHOLDER_EMAIL) {
    return [];
  }

  const payments = await prisma.payment.findMany({
    where: {
      // SQLite/D1 does not expose Prisma's PostgreSQL-only `mode: insensitive`.
      // Every payment write normalizes email, so exact matching is deterministic.
      email: normalizedEmail,
      // "refunded" only matters for partial books, which are refunded but still
      // delivered (tokusho: incomplete illustrations are refunded in full).
      status: { in: ["paid", "refunded", "paid_generation_failed"] },
      // Free 2-page books have no user email and must never be recovered by email.
      plan: { not: FREE_PLAN_KEY },
      // Shelf-pack payments carry the organizer's email, not the participant's:
      // recovering by that email would hand every participant's book to the
      // organizer. Participants get their book back through their own browser.
      shelfPackId: null,
      bookId: { not: null },
    },
    select: {
      status: true,
      book: {
        select: {
          id: true,
          ownerTokenSalt: true,
          status: true,
        },
      },
    },
  });

  const seen = new Set<string>();
  const books: RecoverableBook[] = [];

  for (const payment of payments) {
    const book = payment.book;
    if (
      !book ||
      !book.ownerTokenSalt ||
      seen.has(book.id) ||
      (book.status !== "completed" && book.status !== "partial") ||
      (payment.status !== "paid" && book.status !== "partial")
    ) {
      continue;
    }
    seen.add(book.id);
    books.push({ id: book.id, ownerTokenSalt: book.ownerTokenSalt });
  }

  return books;
}

const RECOVERY_EMAIL_SUBJECT: LocalizedText = {
  ja: "【おもいだな】絵本へのアクセスを復元するリンク",
  en: "[Omoidana] Link to restore access to your memory books",
};

function buildRecoveryEmailBodyLines(
  recoveryUrl: string
): Record<SupportedLocale, string[]> {
  return {
    ja: [
      "おもいだなをご利用いただきありがとうございます。",
      "",
      "以下のリンクを開くと、このメールアドレスで購入された絵本に",
      "このブラウザから再びアクセスできるようになります。",
      "",
      recoveryUrl,
      "",
      "リンクの有効期限は30分です。",
      "このメールに心当たりがない場合は、破棄してください。",
    ],
    en: [
      "Thank you for using Omoidana.",
      "",
      "Open the link below to regain access from this browser to the",
      "memory books purchased with this email address.",
      "",
      recoveryUrl,
      "",
      "This link expires in 30 minutes.",
      "If you did not request this email, please disregard it.",
    ],
  };
}

export function buildRecoveryEmail(
  params: { recoveryUrl: string },
  locale: SupportedLocale = DEFAULT_LOCALE
): { subject: string; text: string } {
  return {
    subject: pickText(RECOVERY_EMAIL_SUBJECT, locale),
    text: buildRecoveryEmailBodyLines(params.recoveryUrl)[locale].join("\n"),
  };
}
