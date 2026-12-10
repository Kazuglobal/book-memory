"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import BookViewer from "@/components/BookViewer";
import type { OwnerImageChange } from "@/components/OwnerImageTools";
import { ChevronLeftIcon, HeartIcon } from "@/components/Icons";
import type { BookProfile } from "@/lib/bookProfile";
import type { PageData } from "@/types";

interface Props {
  title: string;
  pages: PageData[];
  profile?: BookProfile | null;
  profileShared?: boolean;
  onProfileSaved?(profile: BookProfile | null): void;
  /** いいね・かんそうを書ける共有ページ。まだ無い本ではリンクを出さない。 */
  shareHref: string | null;
  onClose(): void;
  /**
   * "sheet": 本棚の詳細シート（全画面の紙）の中で開く。シートに「とじる」が
   * あるので自分の閉じるボタンは出さず、枠も付けずに紙へなじませる。
   */
  variant?: "inline" | "sheet";
  /** 以下は BookViewer へそのまま渡す（持ち主の題名の編集・表紙の題箋）。 */
  bookId?: string;
  editable?: boolean;
  coverImagePath?: string | null;
  authorName?: string | null;
  volumeLabel?: string | null;
  cloth?: { cloth: string; foil: string } | null;
  onTitleSaved?(title: string): void;
  onPageSaved?(pageId: string, text: string): void;
  coverUploaded?: boolean;
  onPageImageChanged?(pageId: string, change: OwnerImageChange): void;
  onCoverImageChanged?(change: OwnerImageChange): void;
}

/**
 * 狭い画面で絵本を読むための、DOM のリーダー。
 *
 * 3D の見開きは 2 ページを画面幅に収めるので、スマホでは 1 ページが約 150px、
 * テクスチャに焼いた本文は画面上で 3〜5px になり、拡大も文字サイズの変更も
 * できない。狭い画面では 3D をやめ、共有ページと同じ 1 ページ表示をその場で開く。
 */
export default function ShelfInlineReader({
  title,
  pages,
  profile,
  profileShared,
  onProfileSaved,
  shareHref,
  onClose,
  variant = "inline",
  bookId,
  editable = false,
  coverImagePath,
  authorName,
  volumeLabel,
  cloth,
  onTitleSaved,
  onPageSaved,
  coverUploaded,
  onPageImageChanged,
  onCoverImageChanged,
}: Props) {
  const t = useTranslations("shelfView");
  const sectionRef = useRef<HTMLElement>(null);
  const inSheet = variant === "sheet";

  // 「よむ」は棚の下のカードにあるので、開いた直後は本が画面の外にある。
  // 先頭へ寄せて、キーボードの起点もここへ移す。シートの中では寄せない:
  // シートは「よむ」で先頭へ戻してあり、寄せるとシートの「とじる」が上へ隠れる。
  useEffect(() => {
    const node = sectionRef.current;
    if (!node) {
      return;
    }
    if (!inSheet) {
      node.scrollIntoView?.({ block: "start" });
    }
    node.focus({ preventScroll: true });
  }, [inSheet]);

  const frameClassName = inSheet
    ? "shelf-inline-reader shelf-inline-reader--sheet scroll-mt-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    : "shelf-inline-reader scroll-mt-20 rounded-3xl border border-line bg-paper-deep px-2 pb-4 pt-3 shadow-book focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) {
          return;
        }
        // Never close the reader over typed text. Inside the reader the open
        // edit takes Esc itself (BookViewer); if focus has left it (clicked on
        // the page, so focus fell back here), Esc does nothing until the edit is
        // saved or cancelled. A text field elsewhere keeps its own Esc.
        if (
          sectionRef.current?.querySelector(".book-viewer[data-editing='true']") ||
          (event.target instanceof Element &&
            event.target.closest("input, textarea, select, [contenteditable='true']"))
        ) {
          event.preventDefault();
          return;
        }
        event.preventDefault();
        onClose();
      }}
      className={frameClassName}
      data-testid="shelf-inline-reader"
    >
      <p className="sr-only" role="status" aria-live="polite">
        {t("shelf3d.readingTitleAnnouncement", { title })}
      </p>
      {/* 英語のラベルは長い。2つが並ばない幅では、切らずに2段にする。 */}
      {(!inSheet || shareHref) && (
        <div
          className={`shelf-inline-reader__top mb-3 flex flex-wrap items-center gap-2 px-1 ${
            inSheet ? "justify-end" : "justify-between"
          }`}
        >
          {!inSheet && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-paper-card px-3.5 text-sm font-bold text-ink shadow-book"
              data-testid="shelf-inline-reader-close"
            >
              <ChevronLeftIcon className="h-[18px] w-[18px]" size={18} />
              {t("shelf3d.close")}
            </button>
          )}
          {shareHref && (
            // A plain full-page link on purpose: the share page reads the shelf
            // URL from document.referrer to offer "← 本棚へもどる"
            // (shelfReferrer.ts). rel="noreferrer" or next/link would drop it.
            <a
              href={shareHref}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-paper-card px-3.5 text-sm font-bold text-ink shadow-book"
            >
              <HeartIcon className="h-4 w-4 text-accent" />
              {t("shelf3d.openSharePage")}
            </a>
          )}
        </div>
      )}
      {/* シートの中のスマホでは、題名は表紙の題箋にある。1 画面を本に譲る。 */}
      <h2
        className={`app-display mb-3 px-1 text-xl leading-snug text-ink ${
          inSheet ? "max-sm:sr-only" : ""
        }`.trim()}
      >
        {title}
      </h2>
      <BookViewer
        title={title}
        pages={pages}
        profile={profile}
        profileShared={profileShared}
        onProfileSaved={onProfileSaved}
        showShareButton={false}
        bookId={bookId}
        editable={editable}
        coverImagePath={coverImagePath}
        authorName={authorName}
        volumeLabel={volumeLabel}
        cloth={cloth}
        onTitleSaved={onTitleSaved}
        onPageSaved={onPageSaved}
        coverUploaded={coverUploaded}
        onPageImageChanged={onPageImageChanged}
        onCoverImageChanged={onCoverImageChanged}
      />
    </section>
  );
}
