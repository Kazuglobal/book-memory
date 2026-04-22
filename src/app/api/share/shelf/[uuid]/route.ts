import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveImagePath } from "@/lib/bookResponse";
import { isValidUuid } from "@/lib/validation";

export async function GET(
  _request: Request,
  { params }: { params: { uuid: string } }
) {
  try {
    const now = new Date();

    if (!isValidUuid(params.uuid)) {
      return NextResponse.json(
        { success: false, error: "本棚が見つかりません" },
        { status: 404 }
      );
    }

    const shelf = await prisma.shelf.findUnique({
      where: { shareUuid: params.uuid },
      include: {
        books: {
          where: {
            book: {
              isLatest: true,
              status: { in: ["completed", "partial"] },
              shareLinks: {
                some: {
                  isPublic: true,
                  expiresAt: { gt: now },
                },
              },
            },
          },
          orderBy: { createdAt: "asc" },
          include: {
            book: {
              include: {
                pages: {
                  where: { pageIndex: 0 },
                  select: { imagePath: true, imageStorageKey: true },
                },
                shareLinks: {
                  where: {
                    isPublic: true,
                    expiresAt: { gt: now },
                  },
                  orderBy: { createdAt: "desc" },
                  take: 1,
                  select: { uuid: true },
                },
              },
            },
          },
        },
      },
    });

    if (!shelf) {
      return NextResponse.json(
        { success: false, error: "本棚が見つかりません" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        shelf: {
          id: shelf.id,
          name: shelf.name,
          shareUuid: shelf.shareUuid,
          createdAt: shelf.createdAt.toISOString(),
          books: shelf.books.map(({ book }) => ({
            id: book.id,
            title: book.title,
            authorName: book.authorName,
            isLatest: book.isLatest,
            illustrationStyle: book.illustrationStyle,
            status: book.status,
            createdAt: book.createdAt.toISOString(),
            coverImagePath: book.pages[0] ? resolveImagePath(book.pages[0]) : null,
            publicShareUuid: book.shareLinks[0]?.uuid ?? null,
          })),
        },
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
