"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import BookViewer from "@/components/BookViewer";
import { ChevronLeftIcon, HeartIcon } from "@/components/Icons";
import type { PageData } from "@/types";

interface Props {
  title: string;
  pages: PageData[];
  /** いいね・かんそうを書ける共有ページ。まだ無い本ではリンクを出さない。 */
  shareHref: string | null;
  onClose(): void;
}

/**
 * 狭い画面で絵本を読むための、DOM のリーダー。
 *
 * 3D の見開きは 2 ページを画面幅に収めるので、スマホでは 1 ページが約 150px、
 * テクスチャに焼いた本文は画面上で 3〜5px になり、拡大も文字サイズの変更も
 * できない。狭い画面では 3D をやめ、共有ページと同じ 1 ページ表示をその場で開く。
 */
export default function ShelfInlineReader({ title, pages, shareHref, onClose }: Props) {
  const t = useTranslations("shelfView");
  const sectionRef = useRef<HTMLElement>(null);

  // 「よむ」は棚の下のカードにあるので、開いた直後は本が画面の外にある。
  // 先頭へ寄せて、キーボードの起点もここへ移す。
  useEffect(() => {
    const node = sectionRef.current;
    if (!node) {
      return;
    }
    node.scrollIntoView?.({ block: "start" });
    node.focus({ preventScroll: true });
  }, []);

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      className="shelf-inline-reader scroll-mt-20 rounded-3xl border border-line bg-paper-deep px-2 pb-4 pt-3 shadow-book focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      data-testid="shelf-inline-reader"
    >
      <p className="sr-only" role="status" aria-live="polite">
        {t("shelf3d.readingTitleAnnouncement", { title })}
      </p>
      {/* 英語のラベルは長い。2つが並ばない幅では、切らずに2段にする。 */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-paper-card px-3.5 text-sm font-bold text-ink shadow-book"
          data-testid="shelf-inline-reader-close"
        >
          <ChevronLeftIcon className="h-[18px] w-[18px]" size={18} />
          {t("shelf3d.close")}
        </button>
        {shareHref && (
          <a
            href={shareHref}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-paper-card px-3.5 text-sm font-bold text-ink shadow-book"
          >
            <HeartIcon className="h-4 w-4 text-accent" />
            {t("shelf3d.openSharePage")}
          </a>
        )}
      </div>
      <h2 className="app-display mb-3 px-1 text-xl leading-snug text-ink">{title}</h2>
      <BookViewer title={title} pages={pages} showShareButton={false} />
    </section>
  );
}
