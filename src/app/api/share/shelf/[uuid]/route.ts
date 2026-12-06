import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { resolveCoverImagePath } from "@/lib/bookResponse";
import { isValidUuid } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";
import { checkShareViewRateLimit, getClientKey } from "@/lib/rateLimit";
import { deserializeShelfGroups } from "@/lib/shelfGroups";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ uuid: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const now = new Date();
    const { uuid } = await params;

    if (!isValidUuid(uuid)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    const rateLimit = await checkShareViewRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.tooManyAccesses") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const shelf = await prisma.shelf.findUnique({
      where: { shareUuid: uuid },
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
                interview: {
                  select: { groupName: true },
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
                _count: {
                  select: {
                    likes: true,
                    comments: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!shelf) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        shelf: {
          id: shelf.id,
          name: shelf.name,
          eventDate: shelf.eventDate ? shelf.eventDate.toISOString() : null,
          description: shelf.description ?? null,
          groups: deserializeShelfGroups(shelf.groupsJson),
          shareUuid: shelf.shareUuid,
          createdAt: shelf.createdAt.toISOString(),
          books: shelf.books.map(({ book }) => ({
            id: book.id,
            title: book.title,
            authorName: book.authorName,
            groupName: book.interview?.groupName ?? null,
            isLatest: book.isLatest,
            illustrationStyle: book.illustrationStyle,
            status: book.status,
            createdAt: book.createdAt.toISOString(),
            coverImagePath: resolveCoverImagePath(book, book.pages[0] ?? null),
            likeCount: book._count?.likes ?? 0,
            commentCount: book._count?.comments ?? 0,
            publicShareUuid: book.shareLinks[0]?.uuid ?? null,
          })),
        },
      },
    });
  } catch (error) {
    return internalServerError(error, "api.share.shelf.GET", locale);
  }
}
