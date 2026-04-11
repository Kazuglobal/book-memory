import type { BookSummary } from "@/types";

export default function ShelfBookGrid({
  shelfName,
  books,
}: {
  shelfName: string;
  books: BookSummary[];
}) {
  if (books.length === 0) {
    return (
      <div className="bg-gradient-to-br from-white via-lavender/5 to-sky/10 rounded-3xl border border-lavender/15 shadow-book p-10 text-center">
        <p className="text-lg font-bold text-charcoal">まだ絵本がありません</p>
        <p className="text-sm text-charcoal-light mt-2">
          参加 URL から絵本が作られると、この本棚に並びます。
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
      {books.map((book) => (
        <a
          key={book.id}
          href={`/book/${book.id}`}
          className="group bg-white rounded-3xl border border-lavender/15 shadow-book overflow-hidden card-lift"
        >
          <div className="aspect-[4/3] relative overflow-hidden bg-gradient-to-br from-sunshine/15 via-lavender/10 to-sky/10">
            {book.coverImagePath ? (
              <img
                src={book.coverImagePath}
                alt={`${book.title} の表紙`}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-charcoal-light text-sm">
                表紙画像を準備中
              </div>
            )}
          </div>
          <div className="p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-charcoal">{book.title}</h3>
              <span className="text-xs px-2.5 py-1 rounded-full bg-lavender/10 text-lavender-dark font-bold">
                {book.status === "partial" ? "一部生成" : "完成"}
              </span>
            </div>
            <p className="text-sm text-charcoal-light">
              作者: {book.authorName || "匿名"}
            </p>
            <p className="text-xs text-charcoal-light/80">
              本棚: {shelfName}
            </p>
          </div>
        </a>
      ))}
    </div>
  );
}
