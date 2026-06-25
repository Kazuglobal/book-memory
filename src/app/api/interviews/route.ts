import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateFirstQuestion } from "@/lib/geminiText";
import { createInterviewOwnerCookie } from "@/lib/interviewOwnership";
import { isValidUuid } from "@/lib/validation";
import {
  MAX_AUTHOR_NAME_LENGTH,
  assertSameOriginRequest,
  internalServerError,
  parseStringField,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import {
  checkInterviewCreationRateLimit,
  getClientKey,
} from "@/lib/rateLimit";

export async function POST(request: Request) {
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    const rateLimit = await checkInterviewCreationRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "インタビューを開始しすぎています。少し待ってから再度お試しください" },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonObject(request);
    const shelfToken =
      typeof body.shelfToken === "string" ? body.shelfToken.trim() : "";
    const authorName = parseStringField(body.authorName, {
      maxLength: MAX_AUTHOR_NAME_LENGTH,
    });
    let interviewData: { shelfId?: string; authorName?: string } = {};

    if (shelfToken) {
      if (
        typeof body.authorName === "string" &&
        body.authorName.trim().length > MAX_AUTHOR_NAME_LENGTH
      ) {
        return NextResponse.json(
          { success: false, error: `参加者名は${MAX_AUTHOR_NAME_LENGTH}文字以内で入力してください` },
          { status: 400 }
        );
      }

      if (!authorName) {
        return NextResponse.json(
          { success: false, error: "参加者名を入力してください" },
          { status: 400 }
        );
      }

      if (!isValidUuid(shelfToken)) {
        return NextResponse.json(
          { success: false, error: "本棚が見つかりません" },
          { status: 404 }
        );
      }

      const shelf = await prisma.shelf.findUnique({
        where: { joinToken: shelfToken },
        select: { id: true },
      });

      if (!shelf) {
        return NextResponse.json(
          { success: false, error: "本棚が見つかりません" },
          { status: 404 }
        );
      }

      interviewData = {
        shelfId: shelf.id,
        authorName,
      };
    }

    const firstQuestion = await generateFirstQuestion();
    const ownerTokenSalt = randomUUID();

    const interview = await prisma.$transaction(async (tx) => {
      const createdInterview = await tx.interview.create({
        data: {
          ...interviewData,
          ownerTokenSalt,
        },
      });

      await tx.interviewTurn.create({
        data: {
          interviewId: createdInterview.id,
          turnIndex: 0,
          role: "assistant",
          content: firstQuestion,
        },
      });

      return createdInterview;
    });

    const response = NextResponse.json({
      success: true,
      data: {
        interviewId: interview.id,
        firstQuestion,
      },
    });

    const ownerCookie = createInterviewOwnerCookie(interview.id, ownerTokenSalt);
    response.cookies.set(ownerCookie.name, ownerCookie.value, ownerCookie.options);

    return response;
  } catch (error) {
    return internalServerError(error, "api.interviews.POST");
  }
}
