import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { toBookResponse } from "@/lib/bookResponse";
import { resolveCoverImagePath } from "@/lib/bookCover";
import { isValidUuid } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";
import { checkShareViewRateLimit, getClientKey } from "@/lib/rateLimit";
import { canModerateBookComments } from "@/lib/shareCommentModeration";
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

// F-4+ / 10b: 棚へ戻る導線を返す条件。
// - 棚ページと同じく「最新版で、完成（partial 含む）した本」だけ。再生成で審査に
//   落ちた旧版は ShelfBook が残っても棚には並ばない。
// - 棚 URL の公開ページは参加リンク（joinToken）を載せており、まとめ払いシートへ
//   つながる参加資格そのもの（AR-001）。本の共有 URL は棚 URL より広く配られるので、
//   匿名の閲覧者には返さない。本の持ち主と、その本を棚に出している幹事だけ。
async function resolveShelfLink(
  request: Request,
  book: { id: string; isLatest: boolean; status: string },
  shelf: { shareUuid: string; name: string } | undefined
): Promise<ShelfLink | null> {
  if (!shelf || !book.isLatest) return null;
  if (book.status !== "completed" && book.status !== "partial") return null;
  if (!(await canModerateBookComments(request, book.id))) return null;
  return { shareUuid: shelf.shareUuid, name: shelf.name };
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
    const shelf = await resolveShelfLink(request, shareLink.book, firstShelfBook?.shelf);

    return NextResponse.json({
      success: true,
      data: {
        book: {
          ...toBookResponse(shareLink.book),
          // /book・本棚と同じ表紙（専用表紙、無ければ AI の絵が付いた最初のページ）。返さないと
          // 共有ページだけ1ページ目の絵が表紙になり、同じ本なのに絵が違って見える。
          coverImagePath: await resolveCoverImagePath(
            {
              id: shareLink.book.id,
              coverStorageKey: shareLink.book.coverStorageKey ?? null,
            },
            shareLink.book.pages
          ),
        },
        navigation,
        shelf,
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return internalServerError(error, "api.share.book.GET", locale);
  }
}
