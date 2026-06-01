import { prisma } from "@/lib/prisma";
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
          pages: {
            where: { pageIndex: 0 },
            select: { imagePath: true },
          },
        },
      },
    },
  });

  return shelfBooks.map(({ book }) => ({
    id: book.id,
    title: book.title,
    authorName: book.authorName,
    isLatest: book.isLatest,
    illustrationStyle: book.illustrationStyle,
    status: book.status as BookSummary["status"],
    createdAt: book.createdAt.toISOString(),
    coverImagePath: book.pages[0]?.imagePath ?? null,
  }));
}
