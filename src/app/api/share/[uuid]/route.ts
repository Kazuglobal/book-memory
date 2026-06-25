import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toBookResponse } from "@/lib/bookResponse";
import { isValidUuid } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";
import { checkShareViewRateLimit, getClientKey } from "@/lib/rateLimit";
import type { ShareNavigation } from "@/types";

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
  try {
    const { uuid } = await params;
    if (!isValidUuid(uuid)) {
      return NextResponse.json(
        { success: false, error: "共有リンクが見つかりません" },
        { status: 404 }
      );
    }

    const rateLimit = await checkShareViewRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "アクセスが集中しています。少し待ってから再度お試しください" },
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
              select: { shelfId: true },
            },
          },
        },
      },
    });

    if (!shareLink) {
      return NextResponse.json(
        { success: false, error: "共有リンクが見つかりません" },
        { status: 404 }
      );
    }

    if (!shareLink.isPublic) {
      return NextResponse.json(
        { success: false, error: "この絵本は非公開に設定されています" },
        { status: 403 }
      );
    }

    if (now > shareLink.expiresAt) {
      return NextResponse.json(
        { success: false, error: "この共有リンクは期限切れです" },
        { status: 410 }
      );
    }

    const navigation = await getShareNavigation({
      bookId: shareLink.book.id,
      shelfId: shareLink.book.shelfBooks?.[0]?.shelfId,
      now,
    });

    return NextResponse.json({
      success: true,
      data: {
        book: toBookResponse(shareLink.book),
        navigation,
      },
    });
  } catch (error) {
    return internalServerError(error, "api.share.book.GET");
  }
}
