"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import { pickText } from "@/lib/i18n";
import { BookOpenIcon, TrashIcon } from "@/components/Icons";
import type { BookSummary } from "@/types";

interface Props {
  book: BookSummary;
}

const CARD_ACCENTS = [
  "from-candy to-coral",
  "from-lavender to-sky",
  "from-mint to-sky",
  "from-sunshine to-coral",
];

export default function BookCard({ book }: Props) {
  const router = useRouter();
  const t = useTranslations("library");
  const locale = useLocale();
  const format = useFormatter();
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(false);

  const style = ILLUSTRATION_STYLES[book.illustrationStyle as keyof typeof ILLUSTRATION_STYLES];
  const date = format.dateTime(new Date(book.createdAt));
  const accentIndex = book.id.charCodeAt(0) % CARD_ACCENTS.length;

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(false);

    try {
      const response = await fetch(`/api/books/${book.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Book deletion failed");
      router.refresh();
    } catch {
      setDeleting(false);
      setDeleteError(true);
    }
  };

  const isReady = book.status === "completed" || book.status === "partial";
  // Every state has a page to open: the finished book, its progress, or the
  // failure screen with the refund note and "make it again" (UX-05). A real
  // link (not a click-only div) also opens from the keyboard and in a new tab.
  const href = isReady ? `/book/${book.id}` : `/generate/${book.id}`;

  return (
    <article className="bg-white rounded-3xl overflow-hidden card-lift shadow-book border border-white/80 group">
      <Link
        href={href}
        className="block rounded-3xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ink"
      >
        {/* 3D Realistic Book Card container with padding around it */}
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

              {/* The title below names the link; the cover repeats it. */}
              {book.coverImagePath ? (
                <img
                  src={book.coverImagePath}
                  alt=""
                  className="realistic-book-card__image"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-charcoal/10 text-charcoal-light/60">
                  <BookOpenIcon className="w-12 h-12" />
                </div>
              )}

              {/* Integrated label strip for title inside cover artwork */}
              <div className="realistic-book-card__label-strip" aria-hidden="true">
                <div className="realistic-book-card__volume">{t("card.brand")}</div>
                <h4 className="realistic-book-card__title">{book.title}</h4>
              </div>
            </div>

            {/* Status badge */}
            {book.status === "generating" && (
              <div className="absolute inset-0 bg-charcoal/60 flex items-center justify-center backdrop-blur-sm z-[20]">
                <span className="text-white text-xs font-bold bg-white/20 px-3 py-1.5 rounded-full border border-white/20 animate-pulse">
                  {t("card.generating")}
                </span>
              </div>
            )}
          </div>

          {isReady && (
            <div
              aria-hidden="true"
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/95 backdrop-blur-sm flex items-center justify-center shadow-md opacity-0 group-hover:opacity-100 transition-opacity z-[25]"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-lavender">
                <polyline points="9 18 15 12 9 6"/>
              </svg>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="px-4 pt-2">
          <h3 className="text-base font-bold text-charcoal truncate">{book.title}</h3>
          {book.authorName && (
            <p className="text-xs text-charcoal-light mt-1">
              {t("card.author", { name: book.authorName })}
            </p>
          )}
          <div className="flex items-center justify-between mt-2">
            <span className="text-xs text-charcoal-light">{date}</span>
            <span className="text-xs bg-lavender/10 text-lavender-dark px-2.5 py-1 rounded-full font-bold">
              {style ? pickText(style.label, locale) : book.illustrationStyle}
            </span>
          </div>
          {book.status === "failed" && (
            <p className="mt-2 text-xs font-bold text-candy-dark">{t("card.failed")}</p>
          )}
        </div>
      </Link>

      {/* Deleting stays outside the link: a control inside a link is not reachable on its own.
          A book still being made cannot be deleted (the API refuses it). */}
      {book.status !== "generating" && (
        <div className="px-4 pb-3">
          {confirmingDelete ? (
            <div role="group" aria-label={t("card.delete")} className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3">
              <p className="text-xs text-red-800">{t("card.deleteConfirm")}</p>
              {deleteError && <p role="alert" className="mt-2 text-xs text-red-800">{t("card.deleteFailed")}</p>}
              <div className="mt-1 flex gap-3">
                <button type="button" onClick={handleDelete} disabled={deleting} className="inline-flex min-h-11 items-center text-xs font-bold text-red-800 disabled:opacity-50">
                  {deleting ? t("card.deleting") : t("card.delete")}
                </button>
                <button type="button" onClick={() => setConfirmingDelete(false)} disabled={deleting} className="inline-flex min-h-11 items-center text-xs text-charcoal-light">
                  {t("card.cancel")}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => { setDeleteError(false); setConfirmingDelete(true); }}
              className="inline-flex min-h-11 items-center gap-1 text-xs text-charcoal-light hover:text-candy transition-colors"
            >
              <TrashIcon className="w-3.5 h-3.5" />
              {t("card.delete")}
            </button>
          )}
        </div>
      )}
    </article>
  );
}
