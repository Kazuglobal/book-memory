"use client";

import { useEffect } from "react";
import type { PageData } from "@/types";
import type { ViewerTurnFace, ViewerTurnSpec } from "@/lib/bookLayout";

interface PageTurnOverlayProps {
  spec: ViewerTurnSpec;
  title: string;
  pages: PageData[];
  isMobile: boolean;
  onComplete: () => void;
}

function renderPageFace(page: PageData, layout: "left" | "right" | "single") {
  return (
    <article
      className={`picture-book-sheet page-turn-overlay__sheet ${
        layout === "right" ? "picture-book-sheet--right" : ""
      }`.trim()}
    >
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
      <div className="picture-book-sheet__body flex h-full flex-col">
        <p className="text-lg sm:text-xl leading-relaxed text-charcoal">
          {page.text}
        </p>
        <div className="mt-auto pt-5 text-xs font-bold tracking-[0.25em] text-charcoal-light/70">
          PAGE {page.pageIndex + 1}
        </div>
      </div>
    </article>
  );
}

function renderCoverFace(title: string, coverImagePath: string | null) {
  return (
    <div className="picture-book-cover min-h-[420px] sm:min-h-[560px] p-6 sm:p-10">
      <div className="picture-book-cover__frame flex h-full flex-col items-center justify-between gap-6 rounded-[28px] p-6 sm:p-10">
        <div className="self-start rounded-full bg-white/55 px-4 py-1 text-xs font-bold tracking-[0.2em] text-charcoal-light">
          OMOIDE EHON
        </div>
        <div className="flex flex-col items-center gap-6 text-center">
          {coverImagePath ? (
            <img
              src={coverImagePath}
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
  );
}

function renderInsideCoverFace() {
  return (
    <div className="page-turn-overlay__inside-cover min-h-[420px] sm:min-h-[560px]">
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
