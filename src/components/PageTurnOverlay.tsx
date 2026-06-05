"use client";

import { useEffect } from "react";
import CoverFace from "./CoverFace";
import type { PageData } from "@/types";
import type { ViewerTurnFace, ViewerTurnSpec } from "@/lib/bookLayout";

// Ornate vine filigree corner decoration for storybook pages
const FiligreeCorner = ({ className }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 100 100"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M 12,12 L 85,12 M 12,12 L 12,85" strokeWidth="2.5" />
    <path d="M 12,12 Q 35,35 65,15 T 85,45" />
    <path d="M 12,12 Q 35,35 15,65 T 45,85" />
    <path d="M 12,12 C 28,28 38,48 28,68" />
    <path d="M 12,12 C 28,28 48,38 68,28" />
    <circle cx="12" cy="12" r="3.5" fill="currentColor" />
    <circle cx="85" cy="12" r="2.5" fill="currentColor" />
    <circle cx="12" cy="85" r="2.5" fill="currentColor" />
  </svg>
);

// Decorative corner node star/diamond for illustration frames
const ArtCornerDecor = ({ className }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 10 10"
    fill="currentColor"
  >
    <path d="M 5,0 L 7,3 L 10,5 L 7,7 L 5,10 L 3,7 L 0,5 L 3,3 Z" />
  </svg>
);

interface PageTurnOverlayProps {
  spec: ViewerTurnSpec;
  title: string;
  pages: PageData[];
  isMobile: boolean;
  onComplete: () => void;
}

function renderPageFace(page: PageData, layout: "left" | "right" | "single") {
  const pageMode = layout === "single" ? "single" : layout === "left" ? "text" : "image";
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
            <p className="text-charcoal font-serif tracking-wide select-none">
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
  pages: PageData[]
) {
  if (face.kind === "cover") {
    return renderCoverFace(title, pages[0]?.imagePath ?? null);
  }

  if (face.kind === "inside-cover") {
    return renderInsideCoverFace();
  }

  return renderPageFace(pages[face.pageIndex], face.layout);
}

export default function PageTurnOverlay({
  spec,
  title,
  pages,
  isMobile,
  onComplete,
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
      <div className="page-turn-overlay__front">
        {renderFace(spec.frontFace, title, pages)}
      </div>
      <div className="page-turn-overlay__back">
        {renderFace(spec.backFace, title, pages)}
      </div>
    </div>
  );
}
