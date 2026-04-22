import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateFirstQuestion } from "@/lib/geminiText";
import { createInterviewOwnerCookie } from "@/lib/interviewOwnership";
import { isValidUuid } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    let body: {
      shelfToken?: string;
      authorName?: string;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      body = {};
    }
    const shelfToken = body.shelfToken?.trim();
    const authorName = body.authorName?.trim();
    let interviewData: { shelfId?: string; authorName?: string } = {};

    if (shelfToken) {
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
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
