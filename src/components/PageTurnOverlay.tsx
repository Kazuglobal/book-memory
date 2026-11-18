"use client";

import { forwardRef, type ReactNode } from "react";
import CoverFace from "./CoverFace";
import MobileBookPage from "./MobileBookPage";
import SpreadSheet from "./SpreadSheet";
import type { PageData } from "@/types";
import type { ViewerTurnFace, ViewerTurnSpec } from "@/lib/bookLayout";

interface CoverDetails {
  coverImagePath?: string | null;
  authorName?: string | null;
  volumeLabel?: string | null;
  cloth?: { cloth: string; foil: string } | null;
}

interface PageTurnOverlayProps extends CoverDetails {
  spec: ViewerTurnSpec;
  segments: number;
  title: string;
  pages: PageData[];
  isMobile: boolean;
  textClassName?: string;
  /** Where a page's text was scrolled to, so the turning leaf shows it from there. */
  scrollTopFor?: (pageId: string) => number;
}

function renderFace(
  face: ViewerTurnFace,
  title: string,
  pages: PageData[],
  cover: CoverDetails,
  textClassName?: string,
  scrollTopFor?: (pageId: string) => number
): ReactNode {
  if (face.kind === "cover") {
    // The same cover as the one at rest, or the turn swaps the art mid-flip.
    return (
      <CoverFace
        title={title}
        coverImagePath={cover.coverImagePath ?? pages[0]?.imagePath ?? null}
        authorName={cover.authorName}
        volumeLabel={cover.volumeLabel}
        cloth={cover.cloth}
      />
    );
  }

  if (face.kind === "inside-cover") {
    return (
      <div className="page-turn-overlay__inside-cover min-h-[300px] sm:min-h-[560px]">
        <div className="page-turn-overlay__inside-cover-panel" />
      </div>
    );
  }

  if (face.kind === "sheet") {
    return (
      <SpreadSheet
        sheet={face.sheet}
        side={face.side}
        pages={pages}
        textClassName={textClassName}
      />
    );
  }

  const page = pages[face.pageIndex];
  if (!page) return null;
  return (
    <div className="mobile-book-page-frame rounded-[10px] overflow-hidden h-full">
      <MobileBookPage
        page={page}
        textClassName={textClassName}
        initialScrollTop={scrollTopFor?.(page.id) ?? 0}
      />
    </div>
  );
}

/**
 * Builds the segmented paper mesh: the leaf is split into vertical strips
 * chained root→tip. The root strip carries the main rotation
 * (var(--turn-angle)) around the spine; every joint adds a small relative
 * rotation (var(--turn-joint)), which bows the paper while it turns. Each
 * strip clips out its slice of the full front/back faces; face visibility
 * swaps at 90° via the --flipped class set by the motion hook.
 */
function buildMesh(
  count: number,
  anchor: "left" | "right",
  front: ReactNode,
  back: ReactNode
): ReactNode {
  let node: ReactNode = null;

  for (let i = count - 1; i >= 0; i--) {
    const shift = (i / count) * 100;
    const frontTransform =
      anchor === "left"
        ? `translateX(-${shift}%)`
        : `translateX(${shift}%)`;
    const backTransform =
      anchor === "left"
        ? `rotateY(180deg) translateX(${shift}%)`
        : `rotateY(180deg) translateX(-${shift}%)`;

    node = (
      <div
        key={i}
        className={`page-leaf__seg ${
          i === 0 ? "page-leaf__seg--root" : "page-leaf__seg--joint"
        } ${i === count - 1 ? "page-leaf__seg--tip" : ""}`.trim()}
        style={i === 0 ? { width: `${100 / count}%` } : undefined}
      >
        <div className="page-leaf__clip">
          <div
            className="page-leaf__face page-leaf__face--front"
            style={{ width: `${count * 100}%`, transform: frontTransform }}
          >
            {front}
          </div>
          <div
            className="page-leaf__face page-leaf__face--back"
            style={{ width: `${count * 100}%`, transform: backTransform }}
          >
            {back}
          </div>
        </div>
        {node}
      </div>
    );
  }

  return node;
}

const PageTurnOverlay = forwardRef<HTMLDivElement, PageTurnOverlayProps>(
  function PageTurnOverlay(
    {
      spec,
      segments,
      title,
      pages,
      isMobile,
      textClassName,
      coverImagePath,
      authorName,
      volumeLabel,
      cloth,
      scrollTopFor,
    },
    ref
  ) {
    const anchor =
      spec.kind === "backward" || spec.kind === "cover-close"
        ? "right"
        : "left";
    const cover = { coverImagePath, authorName, volumeLabel, cloth };
    const front = renderFace(spec.frontFace, title, pages, cover, textClassName, scrollTopFor);
    const back = renderFace(spec.backFace, title, pages, cover, textClassName, scrollTopFor);

    return (
      <div
        ref={ref}
        aria-hidden="true"
        className={`page-turn-overlay page-turn-overlay--${spec.overlaySide} page-turn-overlay--anchor-${anchor} ${
          isMobile ? "page-turn-overlay--mobile" : ""
        }`.trim()}
      >
        <div className="page-turn-overlay__shadow" />
        {buildMesh(segments, anchor, front, back)}
      </div>
    );
  }
);

export default PageTurnOverlay;
