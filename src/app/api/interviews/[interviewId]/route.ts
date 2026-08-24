import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { prisma } from "@/lib/prisma";
import { isValidId } from "@/lib/validation";
import { INTERVIEW_MIN_TURNS } from "@/lib/constants";
import { ensureInterviewOwnerAccess } from "@/lib/interviewOwnership";
import {
  assertSameOriginRequest,
  internalServerError,
  sameOriginError,
} from "@/lib/apiSecurity";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ interviewId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { interviewId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      include: {
        turns: { orderBy: { turnIndex: "asc" } },
      },
    });

    if (!interview) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.notFound") },
        { status: 404 }
      );
    }

    const access = await ensureInterviewOwnerAccess(
      request,
      interviewId,
      interview.ownerTokenSalt
    );

    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.notFound") },
        { status: 404 }
      );
    }

    // Strip server-only / heavy columns from the owner-facing payload. The
    // access check above needs ownerTokenSalt, but the salt must never ship to
    // the client, and the private R2 object key is served via its own gated
    // route — including either here is pure over-exposure.
    const safeInterview: Record<string, unknown> = { ...interview };
    delete safeInterview.ownerTokenSalt;
    delete safeInterview.previewStorageKey;

    const response = NextResponse.json({ success: true, data: safeInterview });
    if (access.claimCookie) {
      response.cookies.set(access.claimCookie);
    }

    return response;
  } catch (error) {
    return internalServerError(error, "api.interviews.detail.GET", locale);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ interviewId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { interviewId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      include: { turns: { orderBy: { turnIndex: "asc" } } },
    });

    if (!interview) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.notFound") },
        { status: 404 }
      );
    }

    const access = await ensureInterviewOwnerAccess(
      request,
      interviewId,
      interview.ownerTokenSalt
    );

    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.notFound") },
        { status: 404 }
      );
    }

    if (interview.status !== "active") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.alreadyCompleted") },
        { status: 400 }
      );
    }

    const answerCount = interview.turns.filter((t) => t.role === "user").length;

    if (answerCount < INTERVIEW_MIN_TURNS) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "interview.minTurnsRequired", {
            min: INTERVIEW_MIN_TURNS,
            current: answerCount,
          }),
        },
        { status: 400 }
      );
    }

    const updated = await prisma.interview.update({
      where: { id: interviewId },
      data: { status: "completed" },
    });

    const response = NextResponse.json({
      success: true,
      data: { id: updated.id, status: updated.status },
    });
    if (access.claimCookie) {
      response.cookies.set(access.claimCookie);
    }

    return response;
  } catch (error) {
    return internalServerError(error, "api.interviews.detail.PATCH", locale);
  }
}
