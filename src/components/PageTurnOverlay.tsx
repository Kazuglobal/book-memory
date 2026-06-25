"use client";

import { useEffect } from "react";
import CoverFace from "./CoverFace";
import { FiligreeCorner } from "./decorations";
import MobileBookPage from "./MobileBookPage";
import type { PageData } from "@/types";
import type { ViewerTurnFace, ViewerTurnSpec } from "@/lib/bookLayout";

interface PageTurnOverlayProps {
  spec: ViewerTurnSpec;
  title: string;
  pages: PageData[];
  isMobile: boolean;
  onComplete: () => void;
  textClassName?: string;
}

function renderPageFace(
  page: PageData,
  layout: "left" | "right" | "single",
  textClassName?: string
) {
  if (layout === "single") {
    return (
      <div className="page-turn-overlay__sheet overflow-hidden h-full relative">
        <MobileBookPage page={page} textClassName={textClassName} />
      </div>
    );
  }

  const pageMode = layout === "left" ? "text" : "image";
  const isImagePage = pageMode === "image";

  return (
    <article
      className={`picture-book-sheet page-turn-overlay__sheet ${
        layout === "right" ? "picture-book-sheet--right" : ""
      } picture-book-sheet--${pageMode} overflow-hidden h-full relative`.trim()}
    >
      {!isImagePage ? (
        <div className="picture-book-sheet__body picture-book-sheet__body--serif flex h-full flex-col relative">
          <FiligreeCorner className="picture-book-sheet__decor-corner picture-book-sheet__decor-corner--tl" />
          <FiligreeCorner className="picture-book-sheet__decor-corner picture-book-sheet__decor-corner--bl" />

          <div className="picture-book-sheet__chapter picture-book-sheet__chapter--serif">
            CHAPTER {page.pageIndex + 1}
          </div>
          
          <div className="flex-1 flex flex-col justify-center my-3 z-10">
            <p className={`text-charcoal font-serif tracking-wide select-none ${textClassName ?? ""}`.trim()}>
              {page.text}
            </p>
          </div>
          
          <div className="mt-auto pt-5 text-xs font-bold tracking-[0.25em] text-charcoal-light/50 font-serif">
            PAGE {page.pageIndex + 1}
          </div>
        </div>
      ) : (
        <div className="w-full h-full relative">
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
          <div className="absolute bottom-4 left-0 right-0 text-center text-[10px] sm:text-xs font-bold tracking-[0.25em] text-white/90 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] font-serif pointer-events-none uppercase">
            PAGE {page.pageIndex + 1}
          </div>
        </div>
      )}
    </article>
  );
}

function getCurlCorner(spec: ViewerTurnSpec): "br" | "bl" {
  if (spec.overlaySide === "right") return "br";
  if (spec.overlaySide === "left") return "bl";
  return spec.kind === "backward" || spec.kind === "cover-close" ? "bl" : "br";
}

function renderCoverFace(title: string, coverImagePath: string | null) {
  return <CoverFace title={title} coverImagePath={coverImagePath} />;
}

function renderInsideCoverFace() {
  return (
    <div className="page-turn-overlay__inside-cover min-h-[300px] sm:min-h-[560px]">
      <div className="page-turn-overlay__inside-cover-panel" />
    </div>
  );
}

function renderFace(
  face: ViewerTurnFace,
  title: string,
  pages: PageData[],
  textClassName?: string
) {
  if (face.kind === "cover") {
    return renderCoverFace(title, pages[0]?.imagePath ?? null);
  }

  if (face.kind === "inside-cover") {
    return renderInsideCoverFace();
  }

  return renderPageFace(pages[face.pageIndex], face.layout, textClassName);
}

export default function PageTurnOverlay({
  spec,
  title,
  pages,
  isMobile,
  onComplete,
  textClassName,
}: PageTurnOverlayProps) {
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      onComplete();
    }
  }, [onComplete]);

  return (
    <div
      aria-hidden="true"
      className={`page-turn-overlay page-turn-overlay--${spec.kind} page-turn-overlay--${spec.overlaySide} ${
        isMobile ? "page-turn-overlay--mobile" : ""
      }`.trim()}
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }

        if (!event.animationName.startsWith("viewer-")) {
          return;
        }

        onComplete();
      }}
    >
      <div className="page-turn-overlay__shadow" />
      <div className={`page-turn-overlay__curl page-turn-overlay__curl--${getCurlCorner(spec)}`} />
      <div className="page-turn-overlay__front">
        {renderFace(spec.frontFace, title, pages, textClassName)}
      </div>
      <div className="page-turn-overlay__back">
        {renderFace(spec.backFace, title, pages, textClassName)}
      </div>
    </div>
  );
}
