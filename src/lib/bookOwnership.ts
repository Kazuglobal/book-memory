import "server-only";

import { decodeCookieValue } from "@/lib/cookieHeader";
import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { matchesOwnershipToken, signOwnershipToken } from "@/lib/ownershipSigning";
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
export const CHECKOUT_CLAIM_MAX_AGE_SECONDS = 60 * 60 * 6;
export const CHECKOUT_CLAIM_TTL_MS = CHECKOUT_CLAIM_MAX_AGE_SECONDS * 1000;

export function isCheckoutClaimWindowOpen(
  bookCreatedAt: Date,
  now: number = Date.now()
): boolean {
  const createdMs = bookCreatedAt.getTime();
  if (!Number.isFinite(createdMs)) {
    return false;
  }
  return now - createdMs <= CHECKOUT_CLAIM_TTL_MS;
}

export function getBookOwnerCookieName(bookId: string): string {
  return `${COOKIE_PREFIX}${bookId}`;
}

function signBookOwnerToken(bookId: string, ownerTokenSalt: string): string {
  return signOwnershipToken({ primaryEnvVar: "BOOK_OWNER_SECRET" }, bookId, ownerTokenSalt);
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

    return decodeCookieValue(trimmed.slice(cookieName.length + 1));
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
    const value = decodeCookieValue(trimmed.slice(separatorIndex + 1));
    cookieMap.set(name, value);
  }

  return cookieMap;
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

const CHECKOUT_CLAIM_HASH_PREFIX = "sha256:";

export function createCheckoutClaimToken(): string {
  return randomUUID();
}

/**
 * One-way verifier stored in D1 Payment.ownerClaimToken so a database read
 * never yields a bearer token usable directly in ehon_checkout_claim_<sessionId>.
 */
export function hashCheckoutClaimToken(rawToken: string): string {
  return `${CHECKOUT_CLAIM_HASH_PREFIX}${createHash("sha256").update(rawToken).digest("hex")}`;
}

/**
 * Constant-time verification of a raw claim cookie against the stored sha256:
 * verifier. Strictly refuses direct replay of stored values or unhashed tokens.
 */
export function matchesCheckoutClaimToken(
  storedVerifier: string,
  rawCookieToken: string | null
): boolean {
  if (!rawCookieToken || !storedVerifier.startsWith(CHECKOUT_CLAIM_HASH_PREFIX)) {
    return false;
  }
  return matchesOwnershipToken(storedVerifier, hashCheckoutClaimToken(rawCookieToken));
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

  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(getBookOwnerCookieName(bookId))?.value ?? null;

  return matchesOwnershipToken(signBookOwnerToken(bookId, book.ownerTokenSalt), cookieValue);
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
      return matchesOwnershipToken(
        signBookOwnerToken(book.id, book.ownerTokenSalt),
        cookieValue
      );
    })
    .map((book) => book.id);
}

export async function getOwnedBookIdsFromCookies(): Promise<string[]> {
  const cookieStore = await cookies();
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

  return matchesOwnershipToken(signBookOwnerToken(bookId, ownerTokenSalt), cookieValue);
}
