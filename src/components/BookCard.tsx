"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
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
  const [deleting, setDeleting] = useState(false);

  const style = ILLUSTRATION_STYLES[book.illustrationStyle as keyof typeof ILLUSTRATION_STYLES];
  const date = new Date(book.createdAt).toLocaleDateString("ja-JP");
  const accentIndex = book.id.charCodeAt(0) % CARD_ACCENTS.length;

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("この絵本を削除しますか？")) return;
    setDeleting(true);

    try {
      await fetch(`/api/books/${book.id}`, { method: "DELETE" });
      router.refresh();
    } catch {
      setDeleting(false);
    }
  };

  const isReady = book.status === "completed" || book.status === "partial";

  return (
    <div
      onClick={() => {
        if (isReady) router.push(`/book/${book.id}`);
        else if (book.status === "generating") router.push(`/generate/${book.id}`);
      }}
      className={`bg-white rounded-3xl overflow-hidden card-lift shadow-book border border-white/80
        ${isReady ? "cursor-pointer" : "cursor-default"}`}
    >
      {/* Cover image with gradient accent */}
      <div className="aspect-[4/3] relative overflow-hidden">
        <div className={`absolute inset-0 bg-gradient-to-br ${CARD_ACCENTS[accentIndex]} opacity-20`} />
        {book.coverImagePath ? (
          <img
            src={book.coverImagePath}
            alt={book.title}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className={`w-full h-full flex items-center justify-center bg-gradient-to-br ${CARD_ACCENTS[accentIndex]} opacity-10`}>
            <BookOpenIcon className="w-14 h-14 text-lavender/50" />
          </div>
        )}
        {/* Status badge */}
        {book.status === "generating" && (
          <div className="absolute inset-0 bg-charcoal/50 flex items-center justify-center backdrop-blur-sm">
            <span className="text-white text-base font-bold bg-white/10 px-4 py-2 rounded-full border border-white/20 animate-pulse">
              ✨ 作成中...
            </span>
          </div>
        )}
        {isReady && (
          <div className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center shadow-sm opacity-0 group-hover:opacity-100 transition-opacity">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-lavender">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </div>
        )}
        {/* Bottom gradient overlay */}
        <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-white/80 to-transparent" />
      </div>

      {/* Info */}
      <div className="px-4 pb-4 pt-2">
        <h3 className="text-base font-bold text-charcoal truncate">{book.title}</h3>
        {book.authorName && (
          <p className="text-xs text-charcoal-light mt-1">作者: {book.authorName}</p>
        )}
        <div className="flex items-center justify-between mt-2">
          <span className="text-xs text-charcoal-light">{date}</span>
          <span className="text-xs bg-lavender/10 text-lavender-dark px-2.5 py-1 rounded-full font-bold">
            {style?.label ?? book.illustrationStyle}
          </span>
        </div>
        <button
          onClick={handleDelete}
          disabled={deleting}
          className="mt-2.5 flex items-center gap-1 text-xs text-charcoal-light/50 hover:text-candy transition-colors"
        >
          <TrashIcon className="w-3.5 h-3.5" />
          {deleting ? "削除中..." : "削除"}
        </button>
      </div>
    </div>
  );
}
