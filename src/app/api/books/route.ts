import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateBookContent } from "@/lib/geminiText";
import { generateBookImages } from "@/lib/geminiImage";
import { isValidId, isValidIllustrationStyle, isValidPricingPlan } from "@/lib/validation";
import { PRICING_PLANS } from "@/lib/constants";
import type { TurnData } from "@/types";
import type { IllustrationStyle, PricingPlan } from "@/lib/constants";

export async function POST(request: Request) {
  try {
    const { interviewId, illustrationStyle, plan = "standard" } = (await request.json()) as {
      interviewId: string;
      illustrationStyle: string;
      plan?: string;
    };

    if (!interviewId || !illustrationStyle) {
      return NextResponse.json(
        { success: false, error: "必須項目が不足しています" },
        { status: 400 }
      );
    }

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    if (!isValidIllustrationStyle(illustrationStyle)) {
      return NextResponse.json(
        { success: false, error: "無効なイラストスタイルです" },
        { status: 400 }
      );
    }

    // Validate interview
    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      include: { turns: { orderBy: { turnIndex: "asc" } } },
    });

    if (!interview || interview.status !== "completed") {
      return NextResponse.json(
        { success: false, error: "インタビューが見つからないか、まだ完了していません" },
        { status: 400 }
      );
    }

    // Check for existing book
    const existing = await prisma.book.findUnique({
      where: { interviewId },
    });
    if (existing) {
      return NextResponse.json({
        success: true,
        data: { bookId: existing.id },
      });
    }

    const turns: TurnData[] = interview.turns.map((t) => ({
      id: t.id,
      turnIndex: t.turnIndex,
      role: t.role as "assistant" | "user",
      content: t.content,
    }));

    // Determine page count from plan
    const validPlan = isValidPricingPlan(plan) ? plan : "standard";
    const pageCount = PRICING_PLANS[validPlan as PricingPlan].pages;

    // Generate book text
    const bookContent = await generateBookContent(turns, illustrationStyle as IllustrationStyle, pageCount);

    // Create book and pages in DB
    const book = await prisma.book.create({
      data: {
        interviewId,
        title: bookContent.title,
        illustrationStyle,
        status: "generating",
        pages: {
          create: bookContent.pages.map((page, index) => ({
            pageIndex: index,
            text: page.text,
            narration: page.narration,
            imageStatus: "pending",
          })),
        },
      },
      include: { pages: true },
    });

    // Fire-and-forget image generation
    generateBookImages(
      book.id,
      bookContent.pages.map((p, i) => ({
        pageIndex: i,
        imagePrompt: p.imagePrompt,
      }))
    ).catch(async (err) => {
      console.error("[books/POST] Image generation failed:", err);
      await prisma.book.update({
        where: { id: book.id },
        data: { status: "failed" },
      });
    });

    return NextResponse.json({
      success: true,
      data: { bookId: book.id },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const books = await prisma.book.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        pages: {
          where: { pageIndex: 0 },
          select: { imagePath: true },
        },
      },
    });

    const data = books.map((b) => ({
      id: b.id,
      title: b.title,
      illustrationStyle: b.illustrationStyle,
      status: b.status,
      createdAt: b.createdAt.toISOString(),
      coverImagePath: b.pages[0]?.imagePath ?? null,
    }));

    return NextResponse.json({ success: true, data: { books: data } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
