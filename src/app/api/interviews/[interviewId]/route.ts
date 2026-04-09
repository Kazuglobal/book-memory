import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValidId } from "@/lib/validation";
import { INTERVIEW_MIN_TURNS } from "@/lib/constants";

export async function GET(
  _request: Request,
  { params }: { params: { interviewId: string } }
) {
  try {
    if (!isValidId(params.interviewId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: params.interviewId },
      include: {
        turns: { orderBy: { turnIndex: "asc" } },
      },
    });

    if (!interview) {
      return NextResponse.json(
        { success: false, error: "インタビューが見つかりません" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: interview });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

export async function PATCH(
  _request: Request,
  { params }: { params: { interviewId: string } }
) {
  try {
    if (!isValidId(params.interviewId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: params.interviewId },
      include: { turns: { orderBy: { turnIndex: "asc" } } },
    });

    if (!interview) {
      return NextResponse.json(
        { success: false, error: "インタビューが見つかりません" },
        { status: 404 }
      );
    }

    if (interview.status !== "active") {
      return NextResponse.json(
        { success: false, error: "このインタビューはすでに完了しています" },
        { status: 400 }
      );
    }

    const answerCount = interview.turns.filter((t) => t.role === "user").length;

    if (answerCount < INTERVIEW_MIN_TURNS) {
      return NextResponse.json(
        {
          success: false,
          error: `最低${INTERVIEW_MIN_TURNS}問は回答してください（現在${answerCount}問）`,
        },
        { status: 400 }
      );
    }

    const updated = await prisma.interview.update({
      where: { id: params.interviewId },
      data: { status: "completed" },
    });

    return NextResponse.json({
      success: true,
      data: { id: updated.id, status: updated.status },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
