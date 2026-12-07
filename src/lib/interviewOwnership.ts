import "server-only";

import { decodeCookieValue } from "@/lib/cookieHeader";
import { cookies } from "next/headers";
import {
  matchesOwnershipToken,
  signOwnershipToken,
} from "@/lib/ownershipSigning";
import { prisma } from "@/lib/prisma";

type CookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
};

const COOKIE_PREFIX = "ehon_interview_owner_";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export function getInterviewOwnerCookieName(interviewId: string): string {
  return `${COOKIE_PREFIX}${interviewId}`;
}

function signInterviewOwnerToken(interviewId: string, ownerTokenSalt: string): string {
  return signOwnershipToken(
    {
      primaryEnvVar: "INTERVIEW_OWNER_SECRET",
      fallbackEnvVars: ["BOOK_OWNER_SECRET"],
    },
    interviewId,
    ownerTokenSalt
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

export function createInterviewOwnerCookie(interviewId: string, ownerTokenSalt: string): {
  name: string;
  value: string;
  options: CookieOptions;
} {
  return {
    name: getInterviewOwnerCookieName(interviewId),
    value: signInterviewOwnerToken(interviewId, ownerTokenSalt),
    options: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: COOKIE_MAX_AGE_SECONDS,
    },
  };
}

// S-M1: interview owner cookies are path="/", so the browser sends every one it
// holds on each request. Enumerate them (id + raw signed value) so a caller can
// verify which interviews this same browser owns — the basis for the
// "one prepaid shelf-pack seat per participant (browser)" cap in redeem.
export function readOwnedInterviewCookies(
  request: Request
): { interviewId: string; value: string }[] {
  return parseOwnedInterviewCookieHeader(request.headers.get("cookie"));
}

/** The same, from a raw Cookie header (a server component has no Request). */
export function parseOwnedInterviewCookieHeader(
  header: string | null
): { interviewId: string; value: string }[] {
  if (!header) {
    return [];
  }

  const results: { interviewId: string; value: string }[] = [];
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(COOKIE_PREFIX)) {
      continue;
    }
    const equalsIndex = trimmed.indexOf("=");
    if (equalsIndex < 0) {
      continue;
    }
    const interviewId = trimmed.slice(COOKIE_PREFIX.length, equalsIndex);
    if (!interviewId) {
      continue;
    }
    results.push({
      interviewId,
      value: decodeCookieValue(trimmed.slice(equalsIndex + 1)),
    });
  }
  return results;
}

// Verify a raw owner-cookie value against a known interview id + salt, without
// re-reading the request. Used to confirm ownership of enumerated cookies.
export function verifyInterviewOwnerToken(
  interviewId: string,
  ownerTokenSalt: string,
  cookieValue: string
): boolean {
  return matchesOwnershipToken(
    signInterviewOwnerToken(interviewId, ownerTokenSalt),
    cookieValue
  );
}

type InterviewAccessResult =
  | {
      ok: true;
      claimCookie?: ReturnType<typeof createInterviewOwnerCookie>;
    }
  | {
      ok: false;
    };

export async function ensureInterviewOwnerAccess(
  request: Request,
  interviewId: string,
  ownerTokenSalt: string | null | undefined
): Promise<InterviewAccessResult> {
  if (!ownerTokenSalt) {
    return { ok: false };
  }

  const cookieValue = parseCookieHeader(
    request.headers.get("cookie"),
    getInterviewOwnerCookieName(interviewId)
  );

  return matchesOwnershipToken(
    signInterviewOwnerToken(interviewId, ownerTokenSalt),
    cookieValue
  )
    ? { ok: true }
    : { ok: false };
}

export async function assertCanEditInterview(
  request: Request,
  interviewId: string,
  ownerTokenSalt: string | null | undefined
): Promise<boolean> {
  const result = await ensureInterviewOwnerAccess(request, interviewId, ownerTokenSalt);
  return result.ok;
}

export async function canEditInterviewById(interviewId: string): Promise<boolean> {
  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: { ownerTokenSalt: true },
  });

  if (!interview?.ownerTokenSalt) {
    return false;
  }

  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(getInterviewOwnerCookieName(interviewId))?.value ?? null;

  return matchesOwnershipToken(
    signInterviewOwnerToken(interviewId, interview.ownerTokenSalt),
    cookieValue
  );
}
