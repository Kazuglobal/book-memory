import { notFound } from "next/navigation";
import type { Metadata } from "next";
import ShelfBookGrid from "@/components/ShelfBookGrid";
import ShelfJoinCta from "@/components/ShelfJoinCta";
import { resolveImagePath } from "@/lib/bookResponse";
import { prisma } from "@/lib/prisma";
import { isValidUuid } from "@/lib/validation";
import type { BookSummary } from "@/types";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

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
  const joinHref = `/join/${shelf.joinToken}?from=shelf`;

  return (
    <div className="flex flex-col gap-8 py-4">
      <section className="rounded-3xl border border-lavender/15 bg-white p-6 shadow-book sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-3">
            <p className="text-sm font-bold text-sky">公開本棚</p>
            <h1 className="text-3xl font-bold text-charcoal">{shelf.name}</h1>
            <p className="text-base text-charcoal-light max-w-2xl">
              完成した最新版の絵本だけを一覧表示しています。カードを開くとそのまま読めます。
            </p>
          </div>
          <ShelfJoinCta
            href={joinHref}
            className="btn-primary w-full sm:w-auto"
            shareUuid={shelf.shareUuid}
            location="shelf_header"
          >
            この本棚に自分の絵本を追加する
          </ShelfJoinCta>
        </div>
      </section>

      <ShelfBookGrid
        shelfName={shelf.name}
        books={books}
        joinHref={joinHref}
        shareUuid={shelf.shareUuid}
      />

      <section className="rounded-3xl border border-sky/20 bg-gradient-to-br from-sky/10 via-white to-lavender/10 p-6 text-center shadow-book">
        <h2 className="text-xl font-bold text-charcoal">あなたの思い出も本棚に並べませんか</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-charcoal-light">
          名前を入力してインタビューを始めると、完成した絵本がこの本棚に追加されます。
        </p>
        <ShelfJoinCta
          href={joinHref}
          className="btn-primary mt-5 w-full sm:w-auto"
          shareUuid={shelf.shareUuid}
          location="shelf_footer"
        >
          絵本を作って参加する
        </ShelfJoinCta>
      </section>
    </div>
  );
}
