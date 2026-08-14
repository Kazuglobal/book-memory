import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { getOwnedBookIdsFromRequest } from "@/lib/bookOwnership";
import { resolveCoverImagePath } from "@/lib/bookResponse";
import { internalServerError } from "@/lib/apiSecurity";
import { getLocaleFromRequest } from "@/lib/requestLocale";

export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  return NextResponse.json(
    {
      success: false,
      error: apiErrorText(locale, "book.generationRequiresCheckout"),
    },
    { status: 403 }
  );
}

export async function GET(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const ownedBookIds = await getOwnedBookIdsFromRequest(request);

    if (ownedBookIds.length === 0) {
      return NextResponse.json({ success: true, data: { books: [] } });
    }

    const books = await prisma.book.findMany({
      where: {
        id: { in: ownedBookIds },
        isLatest: true,
        status: { in: ["completed", "partial", "generating"] },
      },
      orderBy: { createdAt: "desc" },
      include: {
        pages: {
          where: { pageIndex: 0 },
          select: { imagePath: true, imageStorageKey: true },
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
      coverImagePath: resolveCoverImagePath(b, b.pages[0] ?? null),
    }));

    return NextResponse.json({ success: true, data: { books: data } });
  } catch (error) {
    return internalServerError(error, "api.books.GET", locale);
  }
}
