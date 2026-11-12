import "server-only";

import { decodeCookieValue } from "@/lib/cookieHeader";
import { cookies } from "next/headers";
import { matchesOwnershipToken, signOwnershipToken } from "@/lib/ownershipSigning";

// Audit M-6: shelves previously had no owner concept — nobody (not even the
// creator) could rename or delete a shelf. This mirrors the Book/Interview
// HMAC ownership pattern: the creator receives a signed httpOnly cookie at
// creation time. The "shelf:" prefix domain-separates the HMAC message from
// book tokens, so reusing BOOK_OWNER_SECRET as a fallback stays safe.
type CookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
};

const COOKIE_PREFIX = "ehon_shelf_owner_";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

export function getShelfOwnerCookieName(shelfId: string): string {
  return `${COOKIE_PREFIX}${shelfId}`;
}

export function signShelfOwnerToken(shelfId: string, ownerTokenSalt: string): string {
  return signOwnershipToken(
    {
      primaryEnvVar: "SHELF_OWNER_SECRET",
      fallbackEnvVars: ["BOOK_OWNER_SECRET"],
    },
    `shelf:${shelfId}`,
    ownerTokenSalt
  );
}

export function createShelfOwnerCookie(
  shelfId: string,
  ownerTokenSalt: string
): {
  name: string;
  value: string;
  options: CookieOptions;
} {
  return {
    name: getShelfOwnerCookieName(shelfId),
    value: signShelfOwnerToken(shelfId, ownerTokenSalt),
    options: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: COOKIE_MAX_AGE_SECONDS,
    },
  };
}

export async function isShelfOwner(
  shelfId: string,
  ownerTokenSalt: string | null | undefined
): Promise<boolean> {
  if (!ownerTokenSalt) return false;
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(getShelfOwnerCookieName(shelfId))?.value ?? null;
  return matchesOwnershipToken(
    signShelfOwnerToken(shelfId, ownerTokenSalt),
    cookieValue
  );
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

export function assertCanManageShelf(
  request: Request,
  shelfId: string,
  ownerTokenSalt: string | null | undefined
): boolean {
  if (!ownerTokenSalt) {
    return false;
  }

  const cookieValue = parseCookieHeader(
    request.headers.get("cookie"),
    getShelfOwnerCookieName(shelfId)
  );

  return matchesOwnershipToken(
    signShelfOwnerToken(shelfId, ownerTokenSalt),
    cookieValue
  );
}
