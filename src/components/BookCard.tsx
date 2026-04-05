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
      className={`bg-white rounded-3xl overflow-hidden card-lift shadow-book
        ${isReady ? "cursor-pointer" : "cursor-default"}`}
    >
      {/* Colorful top accent */}
      <div className={`h-1.5 bg-gradient-to-r ${CARD_ACCENTS[accentIndex]}`} />

      {/* Cover image */}
      <div className="aspect-[4/3] bg-gradient-to-b from-lavender/10 to-sky/10 relative">
        {book.coverImagePath ? (
          <img
            src={book.coverImagePath}
            alt={book.title}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <BookOpenIcon className="w-12 h-12 text-lavender/40" />
          </div>
        )}
        {book.status === "generating" && (
          <div className="absolute inset-0 bg-charcoal/50 flex items-center justify-center backdrop-blur-sm">
            <span className="text-white text-lg font-bold animate-pulse">
              作成中...
            </span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-4">
        <h3 className="text-lg font-bold text-charcoal truncate">{book.title}</h3>
        <div className="flex items-center justify-between mt-2">
          <span className="text-base text-charcoal-light">{date}</span>
          <span className="text-sm bg-lavender/10 text-lavender-dark px-3 py-1 rounded-full font-bold">
            {style?.label ?? book.illustrationStyle}
          </span>
        </div>
        <button
          onClick={handleDelete}
          disabled={deleting}
          className="mt-3 flex items-center gap-1 text-sm text-candy/60 hover:text-candy transition-colors"
        >
          <TrashIcon className="w-4 h-4" />
          {deleting ? "削除中..." : "削除"}
        </button>
      </div>
    </div>
  );
}
