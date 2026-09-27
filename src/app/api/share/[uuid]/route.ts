import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { toBookResponse } from "@/lib/bookResponse";
import { isValidUuid } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";
import { checkShareViewRateLimit, getClientKey } from "@/lib/rateLimit";
import type { ShareNavigation, ShelfLink } from "@/types";

async function getShareNavigation(params: {
  bookId: string;
  shelfId?: string | null;
  now: Date;
}): Promise<ShareNavigation | null> {
  const { bookId, shelfId, now } = params;
  if (!shelfId) {
    return null;
  }

  const shelfBooks = await prisma.shelfBook.findMany({
    where: {
      shelfId,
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
        select: {
          id: true,
          title: true,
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
  });

  const entries = shelfBooks
    .map(({ book }) => {
      const uuid = book.shareLinks[0]?.uuid;
      if (!uuid) return null;
      return {
        uuid,
        bookId: book.id,
        title: book.title,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const currentIndex = entries.findIndex((entry) => entry.bookId === bookId);
  if (currentIndex === -1) {
    return { previous: null, next: null, position: null };
  }

  const position = { current: currentIndex + 1, total: entries.length };
  if (entries.length === 1) {
    return { previous: null, next: null, position };
  }

  return {
    previous: entries[(currentIndex - 1 + entries.length) % entries.length],
    next: entries[(currentIndex + 1) % entries.length],
    position,
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ uuid: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { uuid } = await params;
    if (!isValidUuid(uuid)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.notFound") },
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

    const now = new Date();
    const shareLink = await prisma.shareLink.findUnique({
      where: { uuid },
      include: {
        book: {
          include: {
            pages: { orderBy: { pageIndex: "asc" } },
            shelfBooks: {
              orderBy: { createdAt: "asc" },
              select: {
                shelfId: true,
                shelf: { select: { shareUuid: true, name: true } },
              },
            },
          },
        },
      },
    });

    if (!shareLink) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.notFound") },
        { status: 404 }
      );
    }

    if (!shareLink.isPublic) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.bookPrivate") },
        { status: 403 }
      );
    }

    if (now > shareLink.expiresAt) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.linkExpired") },
        { status: 410 }
      );
    }

    const firstShelfBook = shareLink.book.shelfBooks?.[0];
    const navigation = await getShareNavigation({
      bookId: shareLink.book.id,
      shelfId: firstShelfBook?.shelfId,
      now,
    });
    // 棚に並んでいる本だけ、その棚（公開ページ）へ戻る導線を返す。
    const shelf: ShelfLink | null = firstShelfBook?.shelf
      ? {
          shareUuid: firstShelfBook.shelf.shareUuid,
          name: firstShelfBook.shelf.name,
        }
      : null;

    return NextResponse.json({
      success: true,
      data: {
        book: toBookResponse(shareLink.book),
        navigation,
        shelf,
      },
    });
  } catch (error) {
    return internalServerError(error, "api.share.book.GET", locale);
  }
}
