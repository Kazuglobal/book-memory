import { prisma } from "@/lib/prisma";
import { COVER_FALLBACK_PAGE_QUERY, resolveCoverImagePath } from "@/lib/bookCover";
import type { BookSummary } from "@/types";

/**
 * 本棚に並ぶ「公開可能な絵本」を取得する共通クエリ。
 * 公開本棚ページ（shareUuid）と参加ページ（joinToken）の双方から再利用する。
 * 最新版かつ completed / partial のものだけを、作成順に返す。
 */
export async function getShelfBooksById(shelfId: string): Promise<BookSummary[]> {
  const shelfBooks = await prisma.shelfBook.findMany({
    where: {
      shelfId,
      book: {
        isLatest: true,
        status: { in: ["completed", "partial"] },
      },
    },
    orderBy: { createdAt: "asc" },
    include: {
      book: {
        include: {
          pages: COVER_FALLBACK_PAGE_QUERY,
          interview: {
            select: {
              groupName: true,
            },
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
  });

  return Promise.all(
    shelfBooks.map(async ({ book }) => ({
      id: book.id,
      title: book.title,
      authorName: book.authorName,
      groupName: book.interview?.groupName ?? null,
      isLatest: book.isLatest,
      illustrationStyle: book.illustrationStyle,
      status: book.status as BookSummary["status"],
      createdAt: book.createdAt.toISOString(),
      coverImagePath: await resolveCoverImagePath(book, book.pages),
      likeCount: book._count?.likes ?? 0,
      commentCount: book._count?.comments ?? 0,
    }))
  );
}
