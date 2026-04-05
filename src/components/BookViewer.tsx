"use client";

import { useState, useCallback } from "react";
import NarrationPlayer from "./NarrationPlayer";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/Icons";
import type { PageData } from "@/types";

interface Props {
  title: string;
  pages: PageData[];
  showShareButton?: boolean;
  bookId?: string;
}

export default function BookViewer({ title, pages, showShareButton = true, bookId }: Props) {
  const [currentPage, setCurrentPage] = useState(-1); // -1 = cover
  const [animating, setAnimating] = useState(false);
  const [animDir, setAnimDir] = useState<"enter" | "exit" | null>(null);

  const totalPages = pages.length;
  const isOnCover = currentPage === -1;
  const page = !isOnCover ? pages[currentPage] : null;

  const goToPage = useCallback(
    (newPage: number) => {
      if (animating) return;
      setAnimating(true);
      setAnimDir("exit");

      setTimeout(() => {
        setCurrentPage(newPage);
        setAnimDir("enter");
      }, 300);

      setTimeout(() => {
        setAnimating(false);
        setAnimDir(null);
      }, 600);
    },
    [animating]
  );

  const goNext = () => {
    if (currentPage < totalPages - 1) goToPage(currentPage + 1);
  };
  const goPrev = () => {
    if (currentPage > -1) goToPage(currentPage - 1);
  };

  // Touch swipe
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const diff = e.changedTouches[0].clientX - touchStartX;
    if (diff > 60) goPrev();
    else if (diff < -60) goNext();
    setTouchStartX(null);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Book display */}
      <div
        className="book-page bg-white rounded-3xl shadow-book overflow-hidden border-2 border-lavender/20"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className={`min-h-[400px] sm:min-h-[500px] flex flex-col ${
            animDir === "enter"
              ? "page-flip-enter"
              : animDir === "exit"
              ? "page-flip-exit"
              : ""
          }`}
        >
          {isOnCover ? (
            /* Cover page */
            <div className="flex-1 flex flex-col items-center justify-center p-8 gap-6 bg-gradient-to-b from-candy/10 via-lavender/10 to-sky/10">
              {pages[0]?.imagePath && (
                <img
                  src={pages[0].imagePath}
                  alt="表紙"
                  className="w-48 h-48 object-cover rounded-3xl shadow-md border-2 border-white"
                />
              )}
              <h2 className="text-3xl font-bold text-charcoal text-center">
                {title}
              </h2>
              <p className="text-charcoal-light text-lg">おもいでえほん</p>
            </div>
          ) : page ? (
            /* Content page */
            <div className="flex-1 flex flex-col">
              {page.imagePath && (
                <div className="w-full aspect-[4/3] relative bg-gradient-to-b from-sky/10 to-lavender/10">
                  <img
                    src={page.imagePath}
                    alt={`${currentPage + 1}ページ目のイラスト`}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-6 flex-1 flex flex-col justify-center">
                <p className="text-xl leading-relaxed text-charcoal text-center">
                  {page.text}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={goPrev}
          disabled={isOnCover || animating}
          className="btn-secondary px-8 py-4 disabled:opacity-30"
        >
          <ChevronLeftIcon className="w-5 h-5" />
          まえ
        </button>

        <span className="text-charcoal-light text-base font-bold bg-lavender/10 px-4 py-1 rounded-full">
          {isOnCover
            ? "表紙"
            : `${currentPage + 1} / ${totalPages}`}
        </span>

        <button
          onClick={goNext}
          disabled={currentPage >= totalPages - 1 || animating}
          className="btn-secondary px-8 py-4 disabled:opacity-30"
        >
          つぎ
          <ChevronRightIcon className="w-5 h-5" />
        </button>
      </div>

      {/* Narration */}
      {page && <NarrationPlayer text={page.narration} />}

      {/* Actions */}
      {showShareButton && bookId && (
        <div className="flex justify-center gap-4 mt-4">
          <a href={`/library`} className="btn-secondary">
            マイライブラリ
          </a>
        </div>
      )}
    </div>
  );
}
