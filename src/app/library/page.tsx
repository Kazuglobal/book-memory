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
      <h1 className="text-2xl font-bold mb-6">
        <span className="bg-gradient-to-r from-candy via-lavender to-sky bg-clip-text text-transparent">
          マイライブラリ
        </span>
      </h1>

      {bookSummaries.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-12">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gradient-to-br from-lavender/20 to-sky/20 animate-float">
            <BookStackIcon className="w-10 h-10 text-lavender" />
          </div>
          <p className="text-charcoal-light text-lg text-center">
            まだ絵本がありません。<br />
            思い出を絵本にしてみましょう。
          </p>
          <a href="/" className="btn-primary">
            思い出を絵本にする
          </a>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {bookSummaries.map((book) => (
            <BookCard key={book.id} book={book} />
          ))}
        </div>
      )}
    </div>
  );
}
