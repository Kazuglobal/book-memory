import { prisma } from "@/lib/prisma";
import BookCard from "@/components/BookCard";
import { BookStackIcon } from "@/components/Icons";
import type { BookSummary } from "@/types";

export default async function LibraryPage() {
  const books = await prisma.book.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      pages: {
        where: { pageIndex: 0 },
        select: { imagePath: true },
      },
    },
  });

  const bookSummaries: BookSummary[] = books.map((b) => ({
    id: b.id,
    title: b.title,
    illustrationStyle: b.illustrationStyle as BookSummary["illustrationStyle"],
    status: b.status as BookSummary["status"],
    createdAt: b.createdAt.toISOString(),
    coverImagePath: b.pages[0]?.imagePath ?? null,
  }));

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
        <a href="/" className="btn-secondary text-sm">
          ＋ 新しく作る
        </a>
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {bookSummaries.map((book) => (
            <BookCard key={book.id} book={book} />
          ))}
        </div>
      )}
    </div>
  );
}
