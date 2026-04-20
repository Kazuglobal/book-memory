"use client";

import { useEffect } from "react";
import CoverFace from "./CoverFace";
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
        <p className="text-base sm:text-lg leading-relaxed text-charcoal">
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
  return <CoverFace title={title} coverImagePath={coverImagePath} />;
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
