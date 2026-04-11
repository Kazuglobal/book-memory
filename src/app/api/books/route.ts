import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValidId } from "@/lib/validation";

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: "絵本生成は決済フローからのみ利用できます",
    },
    { status: 403 }
  );
}

export async function GET() {
  try {
    const books = await prisma.book.findMany({
      where: {
        isLatest: true,
        status: { in: ["completed", "partial", "generating"] },
      },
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
      authorName: b.authorName,
      isLatest: b.isLatest,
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
