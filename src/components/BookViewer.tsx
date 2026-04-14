"use client";

import type { CSSProperties } from "react";
import { useCallback, useEffect, useState } from "react";
import NarrationPlayer from "./NarrationPlayer";
import PageTurnOverlay from "./PageTurnOverlay";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/Icons";
import type { PageData } from "@/types";
import {
  getNextViewerPage,
  getPrevViewerPage,
  getSpreadNarrationText,
  getViewerPageLabel,
  getViewerSpread,
  getViewerTurnSpec,
  type ViewerTurnSpec,
} from "@/lib/bookLayout";

interface Props {
  title: string;
  pages: PageData[];
  showShareButton?: boolean;
  bookId?: string;
}

export default function BookViewer({ title, pages, showShareButton = true, bookId }: Props) {
  const [displayPage, setDisplayPage] = useState(-1); // -1 = cover
  const [turnSpec, setTurnSpec] = useState<ViewerTurnSpec | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobile(mediaQuery.matches);
    sync();
    mediaQuery.addEventListener("change", sync);
    return () => mediaQuery.removeEventListener("change", sync);
  }, []);

  const totalPages = pages.length;
  const visiblePage = turnSpec ? turnSpec.underlayPage : displayPage;
  const displaySpread = getViewerSpread(displayPage, totalPages, isMobile);
  const visibleSpread = getViewerSpread(visiblePage, totalPages, isMobile);
  const isOnCover = displaySpread.kind === "cover";
  const visibleIsOnCover = visibleSpread.kind === "cover";
  const leftPage =
    visibleSpread.kind === "spread" ? pages[visibleSpread.leftIndex] : null;
  const rightPage =
    visibleSpread.kind === "spread" && visibleSpread.rightIndex !== null
      ? pages[visibleSpread.rightIndex]
      : null;
  const primaryPage = leftPage ?? rightPage ?? null;
  const displayLeftPage =
    displaySpread.kind === "spread" ? pages[displaySpread.leftIndex] : null;
  const displayRightPage =
    displaySpread.kind === "spread" && displaySpread.rightIndex !== null
      ? pages[displaySpread.rightIndex]
      : null;
  const pageLabel = getViewerPageLabel(displayPage, totalPages, isMobile);
  const narrationText = getSpreadNarrationText(displayLeftPage, displayRightPage);

  const goToPage = useCallback(
    (newPage: number) => {
      if (turnSpec) {
        return;
      }

      const nextTurnSpec = getViewerTurnSpec(
        displayPage,
        newPage,
        totalPages,
        isMobile
      );

      if (!nextTurnSpec) {
        return;
      }

      setTurnSpec(nextTurnSpec);
    },
    [displayPage, isMobile, totalPages, turnSpec]
  );

  const handleTurnComplete = useCallback(() => {
    setTurnSpec((activeTurnSpec) => {
      if (activeTurnSpec) {
        setDisplayPage(activeTurnSpec.commitPage);
      }
      return null;
    });
  }, []);

  const goNext = () => {
    const nextPage = getNextViewerPage(displayPage, totalPages, isMobile);
    if (nextPage !== displayPage) goToPage(nextPage);
  };
  const goPrev = () => {
    const prevPage = getPrevViewerPage(displayPage, isMobile);
    if (prevPage !== displayPage) goToPage(prevPage);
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
      <div
        className="book-page picture-book-shell overflow-hidden"
        style={{ "--page-edge-opacity": visibleIsOnCover ? "0" : "1" } as CSSProperties}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="min-h-[420px] sm:min-h-[560px]">
          {visibleIsOnCover ? (
            <div className="picture-book-cover min-h-[420px] sm:min-h-[560px] p-6 sm:p-10">
              <div className="picture-book-cover__frame flex h-full flex-col items-center justify-between gap-6 rounded-[28px] p-6 sm:p-10">
                <div className="self-start rounded-full bg-white/55 px-4 py-1 text-xs font-bold tracking-[0.2em] text-charcoal-light">
                  OMOIDE EHON
                </div>
                <div className="flex flex-col items-center gap-6 text-center">
                  {pages[0]?.imagePath ? (
                    <img
                      src={pages[0].imagePath}
                      alt="表紙"
                      className="h-52 w-52 sm:h-64 sm:w-64 object-cover rounded-[28px] border-4 border-white/80 shadow-book"
                    />
                  ) : (
                    <div className="flex h-52 w-52 sm:h-64 sm:w-64 items-center justify-center rounded-[28px] border-4 border-white/70 bg-white/40 text-charcoal-light">
                      表紙イラストを準備中
                    </div>
                  )}
                  <div className="space-y-3">
                    <h2 className="text-3xl sm:text-4xl font-bold text-charcoal text-center leading-tight">
                      {title}
                    </h2>
                    <p className="inline-flex rounded-full bg-white/70 px-4 py-1 text-sm font-bold text-charcoal-light">
                      たいせつな思い出を絵本に
                    </p>
                  </div>
                </div>
                <div className="self-end text-xs font-bold tracking-[0.15em] text-charcoal-light/80">
                  OPEN THE STORY
                </div>
              </div>
            </div>
          ) : primaryPage ? (
            <div
              className={`picture-book-spread ${isMobile ? "picture-book-spread--mobile" : ""}`}
            >
              {!isMobile && <div className="picture-book-gutter" />}
              {[leftPage, rightPage]
                .filter((page): page is PageData => Boolean(page))
                .map((page, index) => (
                  <article key={page.id} className={`picture-book-sheet ${index === 1 ? "picture-book-sheet--right" : ""}`}>
                    <div className="picture-book-sheet__art">
                      {page.imagePath ? (
                        <img
                          src={page.imagePath}
                          alt={`${page.pageIndex + 1}ページ目のイラスト`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-charcoal-light">
                          イラストを準備中
                        </div>
                      )}
                    </div>
                    <div className="picture-book-sheet__body">
                      <p className="text-lg sm:text-xl leading-relaxed text-charcoal">
                        {page.text}
                      </p>
                      <div className="mt-5 text-xs font-bold tracking-[0.25em] text-charcoal-light/70">
                        PAGE {page.pageIndex + 1}
                      </div>
                    </div>
                  </article>
                ))}
              {!isMobile && rightPage === null && (
                <article className="picture-book-sheet picture-book-sheet--blank">
                  <div className="picture-book-sheet__body flex items-center justify-center">
                    <p className="text-sm uppercase tracking-[0.3em] text-charcoal-light/50">
                      The End
                    </p>
                  </div>
                </article>
              )}
              {isMobile && !leftPage && rightPage && (
                <article className="picture-book-sheet picture-book-sheet--right">
                  <div className="picture-book-sheet__body flex items-center justify-center">
                    <p className="text-sm uppercase tracking-[0.3em] text-charcoal-light/50">
                      The End
                    </p>
                  </div>
                </article>
              )}
            </div>
          ) : null}
        </div>
        {turnSpec && (
          <PageTurnOverlay
            spec={turnSpec}
            title={title}
            pages={pages}
            isMobile={isMobile}
            onComplete={handleTurnComplete}
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          onClick={goPrev}
          disabled={isOnCover || turnSpec !== null}
          className="btn-secondary px-6 py-3 disabled:opacity-30"
        >
          <ChevronLeftIcon className="w-5 h-5" />
          まえ
        </button>

        <span className="text-charcoal-light text-sm sm:text-base font-bold bg-lavender/10 px-4 py-1 rounded-full">
          {pageLabel}
        </span>

        <button
          onClick={goNext}
          disabled={displayPage >= totalPages - 1 || turnSpec !== null || totalPages === 0}
          className="btn-secondary px-6 py-3 disabled:opacity-30"
        >
          つぎ
          <ChevronRightIcon className="w-5 h-5" />
        </button>
      </div>

      {narrationText && <NarrationPlayer text={narrationText} />}

      {showShareButton && bookId && (
        <div className="flex justify-center gap-4 mt-2">
          <a href={`/library`} className="btn-secondary">
            マイライブラリ
          </a>
        </div>
      )}
    </div>
  );
}
