import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { prisma } from "@/lib/prisma";
import { generateNextQuestion } from "@/lib/geminiText";
import { INTERVIEW_MAX_TURNS } from "@/lib/constants";
import { isValidId, MAX_CONTENT_LENGTH } from "@/lib/validation";
import type { TurnData } from "@/types";
import { ensureInterviewOwnerAccess } from "@/lib/interviewOwnership";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { checkInterviewTurnRateLimit, getClientKey } from "@/lib/rateLimit";

function toTurnPayload(turn: { id: string; turnIndex: number; role: string; content: string }) {
  return { id: turn.id, turnIndex: turn.turnIndex, role: turn.role, content: turn.content };
}

export async function POST(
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

    const body = await readJsonObject(request);
    const content = typeof body.content === "string" ? body.content : "";

    if (!content || content.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.answerRequired") },
        { status: 400 }
      );
    }

    if (content.trim().length > MAX_CONTENT_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "interview.answerTooLong", {
            max: MAX_CONTENT_LENGTH,
          }),
        },
        { status: 400 }
      );
    }

    const rateLimit = await checkInterviewTurnRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.tooManyAnswerSubmissions") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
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

    const answerText = content.trim();
    const lastTurn = interview.turns.at(-1);
    // The index the client expects its answer to take. Optional: older tabs
    // do not send it.
    const expectedIndex =
      typeof body.turnIndex === "number" && Number.isInteger(body.turnIndex)
        ? body.turnIndex
        : null;
    const answeredTurn =
      expectedIndex !== null && expectedIndex >= 0 && expectedIndex < interview.turns.length
        ? interview.turns[expectedIndex]
        : null;
    const followingTurn = answeredTurn ? interview.turns[answeredTurn.turnIndex + 1] : undefined;
    const wasFullyHandled =
      answeredTurn?.role === "user" &&
      (followingTurn !== undefined || interview.status !== "active");

    if (
      answeredTurn?.role === "user" &&
      followingTurn !== undefined &&
      interview.status === "active" &&
      answeredTurn.content !== answerText
    ) {
      // Another tab already answered this question with something else, and
      // the interview has moved on to the next one.
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.answerOutOfDate") },
        { status: 409 }
      );
    }

    // That answer and what followed it are already saved: only the response
    // was lost. Saving it again would put the same answer in the book twice.
    if (answeredTurn && wasFullyHandled && answeredTurn.content === answerText) {
      const response = NextResponse.json({
        success: true,
        data: {
          userTurn: toTurnPayload(answeredTurn),
          assistantTurn: followingTurn ? toTurnPayload(followingTurn) : null,
          isComplete: interview.status !== "active",
        },
      });
      if (access.claimCookie) {
        response.cookies.set(access.claimCookie);
      }
      return response;
    }

    if (interview.status !== "active") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.alreadyCompleted") },
        { status: 400 }
      );
    }

    // An earlier attempt stored the answer but failed before the next question
    // (AI error, timeout). The reader presses send again: carry on from that
    // answer — with their latest wording — instead of adding a second one.
    const danglingAnswer = lastTurn?.role === "user" ? lastTurn : null;
    let userTurn: { id: string; turnIndex: number; role: string; content: string };
    if (danglingAnswer) {
      userTurn =
        danglingAnswer.content === answerText
          ? danglingAnswer
          : await prisma.interviewTurn.update({
              where: { id: danglingAnswer.id },
              data: { content: answerText },
            });
    } else {
      userTurn = await prisma.interviewTurn.create({
        data: {
          interviewId,
          turnIndex: interview.turns.length,
          role: "user",
          content: answerText,
        },
      });
    }
    const nextIndex = userTurn.turnIndex;
    const earlierTurns = danglingAnswer ? interview.turns.slice(0, -1) : interview.turns;

    // Check if interview is complete (user answered all questions)
    const questionCount = Math.floor((nextIndex + 1) / 2);
    const isComplete = questionCount >= INTERVIEW_MAX_TURNS;

    if (isComplete) {
      await prisma.interview.update({
        where: { id: interviewId },
        data: { status: "completed" },
      });

      const response = NextResponse.json({
        success: true,
        data: {
          userTurn: { id: userTurn.id, turnIndex: userTurn.turnIndex, role: userTurn.role, content: userTurn.content },
          assistantTurn: null,
          isComplete: true,
        },
      });
      if (access.claimCookie) {
        response.cookies.set(access.claimCookie);
      }

      return response;
    }

    // Generate next question
    const allTurns: TurnData[] = [
      ...earlierTurns.map((t) => ({
        id: t.id,
        turnIndex: t.turnIndex,
        role: t.role as "assistant" | "user",
        content: t.content,
      })),
      { id: userTurn.id, turnIndex: userTurn.turnIndex, role: "user" as const, content: userTurn.content },
    ];

    const nextQuestion = await generateNextQuestion(allTurns, locale);

    const assistantTurn = await prisma.interviewTurn.create({
      data: {
        interviewId,
        turnIndex: nextIndex + 1,
        role: "assistant",
        content: nextQuestion,
      },
    });

    const response = NextResponse.json({
      success: true,
      data: {
        userTurn: { id: userTurn.id, turnIndex: userTurn.turnIndex, role: userTurn.role, content: userTurn.content },
        assistantTurn: { id: assistantTurn.id, turnIndex: assistantTurn.turnIndex, role: assistantTurn.role, content: assistantTurn.content },
        isComplete: false,
      },
    });
    if (access.claimCookie) {
      response.cookies.set(access.claimCookie);
    }

    return response;
  } catch (error) {
    return internalServerError(error, "api.interviewTurns.POST", locale);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ interviewId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { interviewId } = await params;
    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      select: { ownerTokenSalt: true },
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

    const turns = await prisma.interviewTurn.findMany({
      where: { interviewId },
      orderBy: { turnIndex: "asc" },
    });

    const response = NextResponse.json({ success: true, data: { turns } });
    if (access.claimCookie) {
      response.cookies.set(access.claimCookie);
    }

    return response;
  } catch (error) {
    return internalServerError(error, "api.interviewTurns.GET", locale);
  }
}
