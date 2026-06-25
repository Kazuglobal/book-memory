import "server-only";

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

    return decodeURIComponent(trimmed.slice(cookieName.length + 1));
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
