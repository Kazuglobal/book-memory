import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateFirstQuestion } from "@/lib/geminiText";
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

    const interview = await prisma.interview.create({ data: interviewData });

    await prisma.interviewTurn.create({
      data: {
        interviewId: interview.id,
        turnIndex: 0,
        role: "assistant",
        content: firstQuestion,
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        interviewId: interview.id,
        firstQuestion,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
