import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateFirstQuestion } from "@/lib/geminiText";

export async function POST() {
  try {
    const firstQuestion = await generateFirstQuestion();

    const interview = await prisma.interview.create({ data: {} });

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
