"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { BookSummary } from "@/types";
import { ChatBubbleIcon, HeartIcon, BookOpenIcon } from "@/components/Icons";
import ShelfJoinCta from "@/components/ShelfJoinCta";
import { getReadBookIds } from "@/lib/readBooks";

type ShelfBookCard = BookSummary & {
  publicShareUuid?: string | null;
};

type SortKey = "newest" | "name";

const CARD_ACCENTS = [
  "from-candy to-coral",
  "from-lavender to-sky",
  "from-mint to-sky",
  "from-sunshine to-coral",
];

function sortBooks(books: ShelfBookCard[], sortKey: SortKey): ShelfBookCard[] {
  const sorted = [...books];
  if (sortKey === "name") {
    sorted.sort((a, b) =>
      (a.authorName ?? "").localeCompare(b.authorName ?? "", "ja")
    );
  } else {
    sorted.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
  return sorted;
}

function SortToggle({
  sortKey,
  onChange,
}: {
  sortKey: SortKey;
  onChange: (key: SortKey) => void;
}) {
  const t = useTranslations("shelfView");
  const options: { key: SortKey; label: string }[] = [
    { key: "newest", label: t("sort.newest") },
    { key: "name", label: t("sort.name") },
  ];

  return (
    <div className="inline-flex rounded-full border border-charcoal/15 bg-white p-1" role="group" aria-label={t("sort.label")}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          onClick={() => onChange(option.key)}
          aria-pressed={sortKey === option.key}
          className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${
            sortKey === option.key
              ? "bg-charcoal text-white"
              : "text-charcoal-light hover:text-charcoal"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function InProgressCard({ authorName }: { authorName: string }) {
  const t = useTranslations("shelfView");
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-lavender/40 bg-lavender/5 p-6 text-center min-h-[220px]">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-lavender/15 text-lg font-bold text-lavender-dark">
        {authorName.slice(0, 1)}
      </span>
      <p className="text-sm font-bold text-charcoal">
        {t("inProgress.making", { authorName })}
      </p>
      <p className="text-xs text-charcoal-light">{t("inProgress.willAppear")}</p>
    </div>
  );
}

export default function ShelfBookGrid({
  shelfName,
  books,
  joinHref,
  shareUuid,
  inProgressAuthors,
  isOwner,
  shelfId,
}: {
  shelfName: string;
  books: ShelfBookCard[];
  joinHref?: string;
  shareUuid?: string;
  inProgressAuthors?: string[];
  isOwner?: boolean;
  shelfId?: string;
}) {
  const t = useTranslations("shelfView");
  const tCommon = useTranslations("common");
  const [sortKey, setSortKey] = useState<SortKey>("newest");
  const [readBookIds, setReadBookIds] = useState<string[] | null>(null);
  const [removedBookIds, setRemovedBookIds] = useState<Set<string>>(new Set());
  const [removeErrors, setRemoveErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setReadBookIds(getReadBookIds());
  }, []);

  const handleRemoveBook = async (bookId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!shelfId) return;

    setRemovedBookIds((prev) => new Set(prev).add(bookId));
    setRemoveErrors((prev) => {
      const next = { ...prev };
      delete next[bookId];
      return next;
    });

    try {
      const response = await fetch(`/api/shelves/${shelfId}/books/${bookId}`, {
        method: "DELETE",
      });
      const json = await response.json();

      if (!json.success) {
        setRemovedBookIds((prev) => {
          const next = new Set(prev);
          next.delete(bookId);
          return next;
        });
        setRemoveErrors((prev) => ({
          ...prev,
          [bookId]: json.error || t("remove.failed"),
        }));
      }
    } catch {
      setRemovedBookIds((prev) => {
        const next = new Set(prev);
        next.delete(bookId);
        return next;
      });
      setRemoveErrors((prev) => ({
        ...prev,
        [bookId]: tCommon("errors.network"),
      }));
    }
  };

  const sortedBooks = useMemo(() => sortBooks(books, sortKey), [books, sortKey]);
  const readSet = useMemo(() => new Set(readBookIds ?? []), [readBookIds]);
  const unreadCount =
    readBookIds === null
      ? 0
      : books.filter((book) => !readSet.has(book.id)).length;

  const placeholders = inProgressAuthors ?? [];

  if (books.length === 0 && placeholders.length === 0) {
    return (
      <div className="bg-gradient-to-br from-white via-lavender/5 to-sky/10 rounded-3xl border border-lavender/15 shadow-book p-10 text-center">
        <p className="text-lg font-bold text-charcoal">{t("empty.title")}</p>
        <p className="text-sm text-charcoal-light mt-2">
          {t("empty.description")}
        </p>
        {joinHref && shareUuid && (
          <ShelfJoinCta
            href={joinHref}
            className="btn-primary mt-6 w-full sm:w-auto"
            shareUuid={shareUuid}
            location="shelf_empty"
          >
            {t("cta.addYourBook")}
          </ShelfJoinCta>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SortToggle sortKey={sortKey} onChange={setSortKey} />
        {readBookIds !== null && unreadCount > 0 && (
          <p className="text-sm font-bold text-coral" role="status">
            {t("unreadNotice", { count: unreadCount })}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
        {sortedBooks.map((book) => {
          if (removedBookIds.has(book.id)) return null;

          const publicShareHref =
            book.publicShareUuid != null ? `/share/${book.publicShareUuid}` : null;
          const isUnread = readBookIds !== null && !readSet.has(book.id);

          const cardClassName =
            "group bg-white rounded-3xl border border-lavender/15 shadow-book overflow-hidden card-lift";

          const accentIndex = book.id.charCodeAt(0) % CARD_ACCENTS.length;

          const removeButton = isOwner && shelfId ? (
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={(e) => handleRemoveBook(book.id, e)}
                className="w-full rounded-b-3xl border-t border-[#c0392b]/15 bg-[#fff1ee]/60 px-4 py-2 text-xs font-bold text-[#9d3328] hover:bg-[#fff1ee]"
                data-testid={`remove-book-${book.id}`}
              >
                {t("remove.button")}
              </button>
              {removeErrors[book.id] && (
                <p className="px-4 pb-2 text-xs text-[#9d3328]" role="alert">
                  {removeErrors[book.id]}
                </p>
              )}
            </div>
          ) : null;

          const cardContent = (
            <>
            <div className="p-4 sm:p-6 flex justify-center bg-gradient-to-br from-sunshine/5 via-lavender/5 to-sky/5 relative">
              <div className={`realistic-book-card realistic-book-card--hoverable w-full max-w-[220px] sm:max-w-[240px] bg-gradient-to-br ${CARD_ACCENTS[accentIndex]}`}>
                <div className="realistic-book-card__spine" />
                <div className="realistic-book-card__crease" />
                <div className="realistic-book-card__pages-right" />
                <div className="realistic-book-card__pages-bottom" />
                <div className="realistic-book-card__pressed-frame" />
                <div className="realistic-book-card__glare" />
                <div className="realistic-book-card__cover-art">
                  <div className="realistic-book-card__cloth" />

                  {book.coverImagePath ? (
                    <img
                      src={book.coverImagePath}
                      alt={t("card.coverAlt", { title: book.title })}
                      className="realistic-book-card__image"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-charcoal/10 text-charcoal-light/60">
                      <BookOpenIcon className="w-12 h-12" />
                    </div>
                  )}

                  <div className="realistic-book-card__label-strip">
                    <div className="realistic-book-card__volume">{t("card.brand")}</div>
                    <h4 className="realistic-book-card__title">{book.title}</h4>
                  </div>
                </div>
              </div>

              {isUnread && (
                <span className="absolute top-3 right-3 z-[25] rounded-full bg-coral px-2.5 py-1 text-xs font-bold text-white shadow-md">
                  {t("card.unread")}
                </span>
              )}

              <div className="absolute bottom-3 left-3 flex items-center gap-2 z-[25]">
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
            <div className="p-3.5 sm:p-4 flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 flex-1 text-sm sm:text-[15px] font-bold text-ink leading-snug line-clamp-2">
                  {book.title}
                </h3>
                {book.status === "partial" && (
                  <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-gold-soft text-[#7d6533] font-bold">
                    {t("card.partial")}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-3">
                {book.authorName || t("card.anonymous")}
              </p>
              {!publicShareHref && (
                <p className="text-xs font-bold text-ink-3/80">
                  {t("card.sharePreparing")}
                </p>
              )}
            </div>
            {removeButton}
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

        {placeholders.map((authorName) => (
          <InProgressCard key={authorName} authorName={authorName} />
        ))}
      </div>

      <p className="text-xs text-charcoal-light/80">{t("shelfLabel", { shelfName })}</p>
    </div>
  );
}
