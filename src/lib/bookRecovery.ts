import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

// Audit H-1: books were reachable only through the HMAC owner cookie — clearing
// cookies or switching devices permanently lost paid books. This module backs a
// magic-link recovery flow: the email entered at Stripe Checkout
// (Payment.email) receives a short-lived signed token; redeeming it re-issues
// the owner cookies for every book bought with that email.

const RECOVERY_TOKEN_TTL_MS = 30 * 60 * 1000;

type RecoveryPayload = {
  email: string;
  exp: number;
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

export function createRecoveryToken(email: string, now = Date.now()): string {
  const payload: RecoveryPayload = {
    email: normalizeRecoveryEmail(email),
    exp: now + RECOVERY_TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encodedPayload}.${signPayload(encodedPayload)}`;
}

export function verifyRecoveryToken(
  token: string,
  now = Date.now()
): { email: string } | null {
  const separatorIndex = token.lastIndexOf(".");
  if (separatorIndex <= 0) {
    return null;
  }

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
    typeof payload.email !== "string" ||
    typeof payload.exp !== "number" ||
    payload.exp < now
  ) {
    return null;
  }

  return { email: payload.email };
}

export type RecoverableBook = {
  id: string;
  ownerTokenSalt: string;
};

export async function findRecoverableBooks(
  email: string
): Promise<RecoverableBook[]> {
  const payments = await prisma.payment.findMany({
    where: {
      email: { equals: normalizeRecoveryEmail(email), mode: "insensitive" },
      status: "paid",
      bookId: { not: null },
    },
    select: {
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
      (book.status !== "completed" && book.status !== "partial")
    ) {
      continue;
    }
    seen.add(book.id);
    books.push({ id: book.id, ownerTokenSalt: book.ownerTokenSalt });
  }

  return books;
}

export function buildRecoveryEmail(params: {
  recoveryUrl: string;
}): { subject: string; text: string } {
  return {
    subject: "【おもいでえほん】絵本へのアクセスを復元するリンク",
    text: [
      "おもいでえほんをご利用いただきありがとうございます。",
      "",
      "以下のリンクを開くと、このメールアドレスで購入された絵本に",
      "このブラウザから再びアクセスできるようになります。",
      "",
      params.recoveryUrl,
      "",
      "リンクの有効期限は30分です。",
      "このメールに心当たりがない場合は、破棄してください。",
    ].join("\n"),
  };
}
