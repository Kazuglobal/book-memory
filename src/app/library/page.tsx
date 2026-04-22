import { prisma } from "@/lib/prisma";
import { getOwnedBookIdsFromCookies } from "@/lib/bookOwnership";
import BookCard from "@/components/BookCard";
import { BookStackIcon } from "@/components/Icons";
import { resolveImagePath } from "@/lib/bookResponse";
import type { BookSummary } from "@/types";
import { getShelfRows } from "@/lib/bookLayout";

export default async function LibraryPage() {
  const ownedBookIds = await getOwnedBookIdsFromCookies();

  if (ownedBookIds.length === 0) {
    return (
      <div className="py-4">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold bg-gradient-to-r from-candy via-lavender to-sky bg-clip-text text-transparent">
              マイライブラリ
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <a href="/shelf/new" className="btn-secondary text-sm">
              共有本棚をつくる
            </a>
            <a href="/" className="btn-secondary text-sm">
              ＋ 新しく作る
            </a>
          </div>
        </div>

        <div className="flex flex-col items-center gap-5 py-16 bg-gradient-to-b from-lavender/5 to-sky/5 rounded-3xl border border-lavender/10">
          <div className="inline-flex items-center justify-center w-24 h-24 rounded-3xl bg-gradient-to-br from-lavender/20 to-sky/10 animate-float border border-lavender/10">
            <BookStackIcon className="w-12 h-12 text-lavender/60" />
          </div>
          <div className="text-center space-y-1">
            <p className="text-charcoal font-bold">まだ絵本がありません</p>
            <p className="text-charcoal-light text-sm">思い出を絵本にしてみましょう。</p>
          </div>
          <a href="/" className="btn-primary">
            思い出を絵本にする ✨
          </a>
        </div>
      </div>
    );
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

  const bookSummaries: BookSummary[] = books.map((b) => ({
    id: b.id,
    title: b.title,
    authorName: b.authorName,
    isLatest: b.isLatest,
    illustrationStyle: b.illustrationStyle as BookSummary["illustrationStyle"],
    status: b.status as BookSummary["status"],
    createdAt: b.createdAt.toISOString(),
    coverImagePath: b.pages[0] ? resolveImagePath(b.pages[0]) : null,
  }));
  const shelfRows = getShelfRows(bookSummaries, 4);

  return (
    <div className="py-4">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold bg-gradient-to-r from-candy via-lavender to-sky bg-clip-text text-transparent">
            マイライブラリ
          </h1>
          {bookSummaries.length > 0 && (
            <p className="text-sm text-charcoal-light mt-1">
              {bookSummaries.length}冊の絵本
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <a href="/shelf/new" className="btn-secondary text-sm">
            共有本棚をつくる
          </a>
          <a href="/" className="btn-secondary text-sm">
            ＋ 新しく作る
          </a>
        </div>
      </div>

      {bookSummaries.length === 0 ? (
        <div className="flex flex-col items-center gap-5 py-16 bg-gradient-to-b from-lavender/5 to-sky/5 rounded-3xl border border-lavender/10">
          <div className="inline-flex items-center justify-center w-24 h-24 rounded-3xl bg-gradient-to-br from-lavender/20 to-sky/10 animate-float border border-lavender/10">
            <BookStackIcon className="w-12 h-12 text-lavender/60" />
          </div>
          <div className="text-center space-y-1">
            <p className="text-charcoal font-bold">まだ絵本がありません</p>
            <p className="text-charcoal-light text-sm">思い出を絵本にしてみましょう。</p>
          </div>
          <a href="/" className="btn-primary">
            思い出を絵本にする ✨
          </a>
        </div>
      ) : (
        <div className="bookshelf-scene flex flex-col gap-8">
          {shelfRows.map((row, rowIndex) => (
            <section key={`shelf-row-${rowIndex}`} className="bookshelf-row">
              <div className="bookshelf-row__back" />
              <div className="bookshelf-row__grid">
                {row.map((book) => (
                  <BookCard key={book.id} book={book} />
                ))}
              </div>
              <div className="bookshelf-row__plank" />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
