"use client";

import { useTranslations } from "next-intl";
import RemoveBookButton from "@/components/RemoveBookButton";
import {
  BookOpenIcon,
  ChatBubbleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HeartIcon,
} from "@/components/Icons";
import type { HudBook } from "./ShelfHud";

interface Props {
  book: HudBook;
  index: number;
  total: number;
  unreadCount: number;
  loading: boolean;
  error: string | null;
  canManage: boolean;
  removing: boolean;
  removeError: string | null;
  onBrowseBy(step: number): void;
  onRead(): void;
  onRetry(): void;
  onRemove(): void;
}

export default function ShelfSelectionDetails({
  book,
  index,
  total,
  unreadCount,
  loading,
  error,
  canManage,
  removing,
  removeError,
  onBrowseBy,
  onRead,
  onRetry,
  onRemove,
}: Props) {
  const t = useTranslations("shelfView");

  return (
    <section className="rounded-3xl border border-line bg-paper-card px-4 py-4 shadow-book sm:px-6" aria-label={book.title}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {book.unread && (
              <span className="rounded-full bg-accent-strong px-2.5 py-1 text-xs font-bold text-white">
                {t("card.unread")}
              </span>
            )}
            {book.status === "partial" && (
              <span className="rounded-full bg-gold-soft px-2.5 py-1 text-xs font-bold text-[#7d6533]">
                {t("card.partial")}
              </span>
            )}
            {unreadCount > 0 && (
              <span className="text-xs font-bold text-accent-deep" role="status">
                {t("unreadNotice", { count: unreadCount })}
              </span>
            )}
          </div>
          <h2 className="app-display mt-2 text-xl leading-snug text-ink sm:text-2xl">{book.title}</h2>
          <p className="mt-1 text-sm text-ink-2">{book.authorName || t("card.anonymous")}</p>
          <div className="mt-2 flex items-center gap-3 text-xs font-bold text-ink-3">
            <span className="inline-flex items-center gap-1"><HeartIcon className="h-3.5 w-3.5 text-accent" />{book.likeCount}</span>
            <span className="inline-flex items-center gap-1"><ChatBubbleIcon className="h-3.5 w-3.5" />{book.commentCount}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onBrowseBy(-1)} disabled={index <= 0} aria-label={t("shelf3d.previousBook")} className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-paper text-ink disabled:opacity-30">
            <ChevronLeftIcon size={18} />
          </button>
          <button type="button" onClick={() => onBrowseBy(1)} disabled={index >= total - 1} aria-label={t("shelf3d.nextBook")} className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-paper text-ink disabled:opacity-30">
            <ChevronRightIcon size={18} />
          </button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onRead} disabled={loading} className="btn-primary inline-flex items-center gap-2 !px-5 !py-2.5 text-sm" data-testid="shelf3d-read">
          <BookOpenIcon className="h-4 w-4" />
          {loading ? t("shelf3d.opening") : t("shelf3d.read")}
        </button>
        {book.publicShareUuid && (
          <a href={`/share/${book.publicShareUuid}`} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-4 py-2.5 text-sm font-bold text-ink hover:bg-paper-deep">
            <ChatBubbleIcon className="h-4 w-4" />
            {t("shelf3d.openSharePage")}
          </a>
        )}
        {canManage && (
          <RemoveBookButton key={book.id} bookId={book.id} title={book.title} authorName={book.authorName} disabled={removing} variant="pill" onConfirm={onRemove} />
        )}
      </div>
      {error && <p className="mt-3 text-sm font-bold text-[#9d3328]" role="alert">{error} <button type="button" onClick={onRetry} className="underline">{t("shelf3d.retry")}</button></p>}
      {removeError && <p className="mt-3 text-sm font-bold text-[#9d3328]" role="alert">{removeError}</p>}
    </section>
  );
}
