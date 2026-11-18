"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { PageData } from "@/types";

interface MobileBookPageProps {
  page: PageData;
  textClassName?: string;
  /** 開いたときの本文の位置（めくりかけて戻ったとき、読んでいた所から）。 */
  initialScrollTop?: number;
}

/**
 * One page on a phone: the illustration on top, the page's text below.
 *
 * The page is exactly as tall as the reader gives it (one screen, see
 * .book-viewer in globals.css). A long text scrolls inside its own box, and a
 * fade at the bottom says there is more; the buttons below never move.
 */
export default function MobileBookPage({
  page,
  textClassName,
  initialScrollTop = 0,
}: MobileBookPageProps) {
  const t = useTranslations("book.page");
  const captionRef = useRef<HTMLDivElement>(null);
  const [hasMore, setHasMore] = useState(false);

  // Only on mount: later changes of the prop must not yank the text the
  // reader is scrolling.
  const initialScrollRef = useRef(initialScrollTop);
  useLayoutEffect(() => {
    const node = captionRef.current;
    if (node && initialScrollRef.current > 0) {
      node.scrollTop = initialScrollRef.current;
    }
  }, []);

  useEffect(() => {
    const node = captionRef.current;
    if (!node) {
      return;
    }
    const update = () => {
      setHasMore(node.scrollHeight - node.clientHeight - node.scrollTop > 2);
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(node);
    return () => {
      node.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [page.text, textClassName]);

  return (
    <article className="mobile-book-page">
      <div className="mobile-book-page__art">
        {page.imagePath ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={page.imagePath}
            alt={t("illustrationAlt", { pageNumber: page.pageIndex + 1 })}
            className="h-full w-full object-cover select-none"
            draggable={false}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-charcoal-light bg-charcoal/5 font-serif">
            {t("illustrationPreparing")}
          </div>
        )}
      </div>

      <div
        ref={captionRef}
        className="mobile-book-page__caption"
        data-more={hasMore ? "true" : "false"}
      >
        <p className={`select-none ${textClassName ?? ""}`.trim()}>
          {page.text}
        </p>

        <div className="picture-book-sheet__pageno">{page.pageIndex + 1}</div>
      </div>
    </article>
  );
}
