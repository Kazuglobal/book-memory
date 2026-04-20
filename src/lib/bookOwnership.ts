import "server-only";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

type CookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
};

const COOKIE_PREFIX = "ehon_owner_";
const CHECKOUT_CLAIM_COOKIE_PREFIX = "ehon_checkout_claim_";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;
const CHECKOUT_CLAIM_MAX_AGE_SECONDS = 60 * 60 * 6;

function getBookOwnershipSecret(): string {
  const configured =
    process.env.BOOK_OWNER_SECRET?.trim() ||
    process.env.STRIPE_WEBHOOK_SECRET?.trim() ||
    process.env.STRIPE_SECRET_KEY?.trim();

  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") {
    return "dev-book-owner-secret";
  }

  throw new Error("Missing required environment variable: BOOK_OWNER_SECRET");
}

export function getBookOwnerCookieName(bookId: string): string {
  return `${COOKIE_PREFIX}${bookId}`;
}

function signBookOwnerToken(bookId: string, ownerTokenSalt: string): string {
  return createHmac("sha256", getBookOwnershipSecret())
    .update(`${bookId}:${ownerTokenSalt}`)
    .digest("hex");
}

function parseCookieHeader(cookieHeader: string | null, cookieName: string): string | null {
  if (!cookieHeader) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${cookieName}=`)) {
      continue;
    }

    return decodeURIComponent(trimmed.slice(cookieName.length + 1));
  }

  return null;
}

function parseCookieMap(cookieHeader: string | null): Map<string, string> {
  const cookieMap = new Map<string, string>();

  if (!cookieHeader) {
    return cookieMap;
  }

  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }

    const name = trimmed.slice(0, separatorIndex);
    const value = decodeURIComponent(trimmed.slice(separatorIndex + 1));
    cookieMap.set(name, value);
  }

  return cookieMap;
}

function matchesSignedToken(expected: string, actual: string | null): boolean {
  if (!actual) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);

  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, actualBuffer);
}

export function createBookOwnerCookie(bookId: string, ownerTokenSalt: string): {
  name: string;
  value: string;
  options: CookieOptions;
} {
  return {
    name: getBookOwnerCookieName(bookId),
    value: signBookOwnerToken(bookId, ownerTokenSalt),
    options: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: COOKIE_MAX_AGE_SECONDS,
    },
  };
}

export function createCheckoutClaimToken(): string {
  return randomUUID();
}

export function createCheckoutClaimCookie(sessionId: string, claimToken: string): {
  name: string;
  value: string;
  options: CookieOptions;
} {
  return {
    name: `${CHECKOUT_CLAIM_COOKIE_PREFIX}${sessionId}`,
    value: claimToken,
    options: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: CHECKOUT_CLAIM_MAX_AGE_SECONDS,
    },
  };
}

export function clearCheckoutClaimCookie(sessionId: string): {
  name: string;
  value: string;
  options: CookieOptions;
} {
  return {
    name: `${CHECKOUT_CLAIM_COOKIE_PREFIX}${sessionId}`,
    value: "",
    options: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    },
  };
}

export function readCheckoutClaimCookie(request: Request, sessionId: string): string | null {
  return parseCookieHeader(
    request.headers.get("cookie"),
    `${CHECKOUT_CLAIM_COOKIE_PREFIX}${sessionId}`
  );
}

export async function canEditBookById(bookId: string): Promise<boolean> {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: { ownerTokenSalt: true },
  });

  if (!book?.ownerTokenSalt) {
    return false;
  }

  const cookieStore = cookies();
  const cookieValue = cookieStore.get(getBookOwnerCookieName(bookId))?.value ?? null;

  return matchesSignedToken(signBookOwnerToken(bookId, book.ownerTokenSalt), cookieValue);
}

async function resolveOwnedBookIds(cookieMap: Map<string, string>): Promise<string[]> {
  const candidateBookIds = [...cookieMap.keys()]
    .filter((name) => name.startsWith(COOKIE_PREFIX))
    .map((name) => name.slice(COOKIE_PREFIX.length))
    .filter(Boolean);

  if (candidateBookIds.length === 0) {
    return [];
  }

  const books = await prisma.book.findMany({
    where: { id: { in: candidateBookIds } },
    select: { id: true, ownerTokenSalt: true },
  });

  return books
    .filter((book) => {
      if (!book.ownerTokenSalt) {
        return false;
      }

      const cookieValue = cookieMap.get(getBookOwnerCookieName(book.id)) ?? null;
      return matchesSignedToken(signBookOwnerToken(book.id, book.ownerTokenSalt), cookieValue);
    })
    .map((book) => book.id);
}

export async function getOwnedBookIdsFromCookies(): Promise<string[]> {
  const cookieStore = cookies();
  const cookieMap = new Map(
    cookieStore.getAll().map((cookie) => [cookie.name, cookie.value])
  );
  return resolveOwnedBookIds(cookieMap);
}

export async function getOwnedBookIdsFromRequest(request: Request): Promise<string[]> {
  return resolveOwnedBookIds(parseCookieMap(request.headers.get("cookie")));
}

export async function assertCanEditBook(
  request: Request,
  bookId: string,
  ownerTokenSalt: string | null | undefined
): Promise<boolean> {
  if (!ownerTokenSalt) {
    return false;
  }

  const cookieValue = parseCookieHeader(
    request.headers.get("cookie"),
    getBookOwnerCookieName(bookId)
  );

  return matchesSignedToken(signBookOwnerToken(bookId, ownerTokenSalt), cookieValue);
}
