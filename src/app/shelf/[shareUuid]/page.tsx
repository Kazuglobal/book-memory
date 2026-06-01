import { notFound } from "next/navigation";
import ShelfBookGrid from "@/components/ShelfBookGrid";
import { resolveImagePath } from "@/lib/bookResponse";
import { prisma } from "@/lib/prisma";
import { isValidUuid } from "@/lib/validation";
import type { BookSummary } from "@/types";

export default async function ShelfPage({
  params,
}: {
  params: Promise<{ shareUuid: string }>;
}) {
  const now = new Date();
  const { shareUuid } = await params;

  if (!isValidUuid(shareUuid)) {
    notFound();
  }

  const shelf = await prisma.shelf.findUnique({
    where: { shareUuid },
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
    notFound();
  }

  const books = shelf.books.map(({ book }) => ({
    id: book.id,
    title: book.title,
    authorName: book.authorName,
    isLatest: book.isLatest,
    illustrationStyle: book.illustrationStyle,
    status: book.status as BookSummary["status"],
    createdAt: book.createdAt.toISOString(),
    coverImagePath: book.pages[0] ? resolveImagePath(book.pages[0]) : null,
    likeCount: book._count?.likes ?? 0,
    commentCount: book._count?.comments ?? 0,
    publicShareUuid: book.shareLinks[0]?.uuid ?? null,
  }));

  return (
    <div className="flex flex-col gap-8 py-4">
      <section className="space-y-3">
        <p className="text-sm font-bold text-sky">公開本棚</p>
        <h1 className="text-3xl font-bold text-charcoal">{shelf.name}</h1>
        <p className="text-base text-charcoal-light max-w-2xl">
          完成した最新版の絵本だけを一覧表示しています。カードを開くとそのまま読めます。
        </p>
      </section>

      <ShelfBookGrid shelfName={shelf.name} books={books} />
    </div>
  );
}
