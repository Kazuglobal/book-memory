import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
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
import {
  createInterviewWithFirstTurnD1,
  isD1Runtime,
} from "@/lib/d1Atomic";
import { deserializeShelfGroups } from "@/lib/shelfGroups";

export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const rateLimit = await checkInterviewCreationRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.tooManyStarts") },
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
    let interviewData: { shelfId?: string; authorName?: string; groupName?: string } = {};

    if (shelfToken) {
      if (
        typeof body.authorName === "string" &&
        body.authorName.trim().length > MAX_AUTHOR_NAME_LENGTH
      ) {
        return NextResponse.json(
          {
            success: false,
            error: apiErrorText(locale, "interview.participantNameTooLong", {
              max: MAX_AUTHOR_NAME_LENGTH,
            }),
          },
          { status: 400 }
        );
      }

      if (!authorName) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "interview.participantNameRequired") },
          { status: 400 }
        );
      }

      if (!isValidUuid(shelfToken)) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "shelf.notFound") },
          { status: 404 }
        );
      }

      const shelf = await prisma.shelf.findUnique({
        where: { joinToken: shelfToken },
        select: { id: true, groupsJson: true },
      });

      if (!shelf) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "shelf.notFound") },
          { status: 404 }
        );
      }

      const shelfGroups = deserializeShelfGroups(shelf.groupsJson);
      let groupName: string | undefined;
      if (shelfGroups.length > 0) {
        const rawGroupName =
          typeof body.groupName === "string" ? body.groupName.trim() : "";
        if (!rawGroupName) {
          return NextResponse.json(
            { success: false, error: apiErrorText(locale, "interview.groupRequired") },
            { status: 400 }
          );
        }
        if (!shelfGroups.includes(rawGroupName)) {
          return NextResponse.json(
            { success: false, error: apiErrorText(locale, "interview.invalidGroup") },
            { status: 400 }
          );
        }
        groupName = rawGroupName;
      }

      interviewData = {
        shelfId: shelf.id,
        authorName,
        ...(groupName ? { groupName } : {}),
      };
    }

    const firstQuestion = await generateFirstQuestion(locale);
    const ownerTokenSalt = randomUUID();

    const interview = isD1Runtime()
      ? await createInterviewWithFirstTurnD1({
          ...interviewData,
          ownerTokenSalt,
          firstQuestion,
        })
      : await prisma.$transaction(async (tx) => {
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
    return internalServerError(error, "api.interviews.POST", locale);
  }
}
