"use client";

import { FiligreeCorner } from "./decorations";
import type { PageData } from "@/types";

interface MobileBookPageProps {
  page: PageData;
  textClassName?: string;
}

/**
 * Single full-width mobile page: a large illustration on top with the page's
 * text as a caption below — the "open a picture book to one page" feel,
 * instead of squeezing a two-column spread into a narrow screen.
 */
export default function MobileBookPage({ page, textClassName }: MobileBookPageProps) {
  return (
    <article className="mobile-book-page">
      <div className="mobile-book-page__art">
        {page.imagePath ? (
          <img
            src={page.imagePath}
            alt={`${page.pageIndex + 1}ページ目のイラスト`}
            className="h-full w-full object-cover select-none"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-charcoal-light bg-charcoal/5 font-serif">
            イラストを準備中
          </div>
        )}
      </div>

      <div className="mobile-book-page__caption picture-book-sheet__body--serif flex flex-col relative">
        <FiligreeCorner className="picture-book-sheet__decor-corner picture-book-sheet__decor-corner--tl" />

        <div className="picture-book-sheet__chapter picture-book-sheet__chapter--serif">
          CHAPTER {page.pageIndex + 1}
        </div>

        <p className={`text-charcoal font-serif tracking-wide select-none ${textClassName ?? ""}`.trim()}>
          {page.text}
        </p>

        <div className="mt-auto pt-3 text-xs font-bold tracking-[0.25em] text-charcoal-light/50 font-serif">
          PAGE {page.pageIndex + 1}
        </div>
      </div>
    </article>
  );
}
