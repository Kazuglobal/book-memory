import type { BookSummary } from "@/types";
import { ChatBubbleIcon, HeartIcon, BookOpenIcon } from "@/components/Icons";
import ShelfJoinCta from "@/components/ShelfJoinCta";

type ShelfBookCard = BookSummary & {
  publicShareUuid?: string | null;
};

const CARD_ACCENTS = [
  "from-candy to-coral",
  "from-lavender to-sky",
  "from-mint to-sky",
  "from-sunshine to-coral",
];

export default function ShelfBookGrid({
  shelfName,
  books,
  joinHref,
  shareUuid,
}: {
  shelfName: string;
  books: ShelfBookCard[];
  joinHref?: string;
  shareUuid?: string;
}) {
  if (books.length === 0) {
    return (
      <div className="bg-gradient-to-br from-white via-lavender/5 to-sky/10 rounded-3xl border border-lavender/15 shadow-book p-10 text-center">
        <p className="text-lg font-bold text-charcoal">まだ絵本がありません</p>
        <p className="text-sm text-charcoal-light mt-2">
          参加 URL から絵本が作られると、この本棚に並びます。
        </p>
        {joinHref && shareUuid && (
          <ShelfJoinCta
            href={joinHref}
            className="btn-primary mt-6 w-full sm:w-auto"
            shareUuid={shareUuid}
            location="shelf_empty"
          >
            この本棚に自分の絵本を追加する
          </ShelfJoinCta>
        )}
      </div>
    );
  }

  return (
    <div className="flex gap-5 overflow-x-auto pb-4 snap-x snap-mandatory">
      {books.map((book) => {
        const publicShareHref =
          book.publicShareUuid != null ? `/share/${book.publicShareUuid}` : null;

        const cardClassName =
          "group min-w-[230px] max-w-[270px] sm:min-w-[260px] sm:max-w-[300px] snap-start bg-white rounded-3xl border border-lavender/15 shadow-book overflow-hidden card-lift";

        const accentIndex = book.id.charCodeAt(0) % CARD_ACCENTS.length;

        const cardContent = (
          <>
          <div className="p-6 flex justify-center bg-gradient-to-br from-sunshine/5 via-lavender/5 to-sky/5 relative">
            <div className={`realistic-book-card realistic-book-card--hoverable w-full max-w-[220px] sm:max-w-[240px] bg-gradient-to-br ${CARD_ACCENTS[accentIndex]}`}>
              {/* Spine */}
              <div className="realistic-book-card__spine" />
              <div className="realistic-book-card__crease" />
              
              {/* Pages edges simulating book thickness */}
              <div className="realistic-book-card__pages-right" />
              <div className="realistic-book-card__pages-bottom" />
              
              {/* Pressed frame inside the cover */}
              <div className="realistic-book-card__pressed-frame" />
              
              {/* Glare/lighting overlay */}
              <div className="realistic-book-card__glare" />

              {/* Cover Art */}
              <div className="realistic-book-card__cover-art">
                {/* Cloth texture */}
                <div className="realistic-book-card__cloth" />
                
                {book.coverImagePath ? (
                  <img
                    src={book.coverImagePath}
                    alt={`${book.title} の表紙`}
                    className="realistic-book-card__image"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-charcoal/10 text-charcoal-light/60">
                    <BookOpenIcon className="w-12 h-12" />
                  </div>
                )}
                
                {/* Integrated label strip for title inside cover artwork */}
                <div className="realistic-book-card__label-strip">
                  <div className="realistic-book-card__volume">Memory Book</div>
                  <h4 className="realistic-book-card__title">{book.title}</h4>
                </div>
              </div>
            </div>

            <div className="absolute bottom-4 left-4 flex items-center gap-2 z-[25]">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-charcoal shadow-md backdrop-blur">
                <HeartIcon className="h-3.5 w-3.5 text-coral" />
                {book.likeCount}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-charcoal shadow-md backdrop-blur">
                <ChatBubbleIcon className="h-3.5 w-3.5 text-lavender" />
                {book.commentCount}
              </span>
            </div>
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
            {!publicShareHref && (
              <p className="text-xs font-bold text-charcoal-light/70">
                公開リンクを準備中
              </p>
            )}
          </div>
          </>
        );

        if (!publicShareHref) {
          return (
            <div key={book.id} className={cardClassName}>
              {cardContent}
            </div>
          );
        }

        return (
          <a
            key={book.id}
            href={publicShareHref}
            className={cardClassName}
          >
            {cardContent}
          </a>
        );
      })}
    </div>
  );
}
