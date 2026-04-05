import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValidId } from "@/lib/validation";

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
