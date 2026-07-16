"use client";

import type { ReactNode } from "react";
import type { PageData } from "@/types";
import type { ViewerSheetContent } from "@/lib/bookLayout";

interface SpreadSheetProps {
  sheet: ViewerSheetContent;
  side: "left" | "right";
  pages: PageData[];
  textClassName?: string;
  /**
   * BookViewer injects its editable text body (edit affordance + textarea)
   * here; the page-turn overlay omits it and gets the plain paragraph.
   */
  renderTextBody?: (page: PageData) => ReactNode;
}

/**
 * One desktop half-page of the open book. Renders one of three sheet kinds:
 * story text on quiet paper, a full-bleed illustration, or the closing
 * blank (「おしまい」) sheet.
 */
export default function SpreadSheet({
  sheet,
  side,
  pages,
  textClassName,
  renderTextBody,
}: SpreadSheetProps) {
  const sideClass = side === "right" ? " picture-book-sheet--right" : "";

  if (sheet.mode === "blank") {
    return (
      <article
        className={`picture-book-sheet${sideClass} picture-book-sheet--blank overflow-hidden h-full relative`}
      >
        <div className="picture-book-sheet__body flex items-center justify-center">
          <p className="select-none">おしまい</p>
        </div>
      </article>
    );
  }

  const page = pages[sheet.pageIndex];
  if (!page) {
    return null;
  }

  if (sheet.mode === "image") {
    return (
      <article
        className={`picture-book-sheet${sideClass} picture-book-sheet--image overflow-hidden h-full relative`}
      >
        <div className="w-full h-full relative">
          {page.imagePath ? (
            <img
              src={page.imagePath}
              alt={`${page.pageIndex + 1}ページ目のイラスト`}
              className="h-full w-full object-cover select-none"
              draggable={false}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-sm text-charcoal-light bg-charcoal/5">
              イラストを準備中
            </div>
          )}
        </div>
      </article>
    );
  }

  return (
    <article
      className={`picture-book-sheet${sideClass} picture-book-sheet--text overflow-hidden h-full relative`}
    >
      <div className="picture-book-sheet__body flex h-full flex-col relative">
        <div className="flex-1 flex flex-col justify-center z-10">
          {renderTextBody ? (
            renderTextBody(page)
          ) : (
            <p className={`select-none ${textClassName ?? ""}`.trim()}>
              {page.text}
            </p>
          )}
        </div>

        <div className="picture-book-sheet__pageno">{page.pageIndex + 1}</div>
      </div>
    </article>
  );
}
