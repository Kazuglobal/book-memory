"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import CoverFace from "@/components/CoverFace";
import { PencilIcon } from "@/components/Icons";
import ShareDialog from "@/components/ShareDialog";
import type { OwnerImageChange } from "@/components/OwnerImageTools";
import BookDetailSheet from "@/components/shelfArchive/BookDetailSheet";
import type { ArchiveBook } from "@/components/shelfArchive/types";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import { pickText, type SupportedLocale } from "@/lib/i18n";
import { clothPaletteFor } from "@/lib/shelf3d/palette";
import { isValidIllustrationStyle } from "@/lib/validation";
import type { BookStatus, PageData } from "@/types";
import styles from "./ownerBook.module.css";

export interface OwnerBook {
  id: string;
  title: string;
  authorName: string | null;
  illustrationStyle: string;
  status: BookStatus;
  /** ISO 8601 */
  createdAt: string;
  coverImagePath: string | null;
  /** 表紙に、持ち主がアップロードした写真が出ているか。 */
  coverUploaded?: boolean;
  publicShareUuid: string | null;
}

interface Props {
  book: OwnerBook;
  pages: PageData[];
  editable: boolean;
  /** 本棚での巻数（"01"）。本棚に並んでいない本は null。 */
  volumeLabel: string | null;
  /** 本棚から来た本なら、その棚の名前。 */
  shelfName: string | null;
  /** 共有リンクの今の状態。共有の設定はここで描く（変えたらシートの「いいね・かんそう」も追いつかせるため）。 */
  share: { existingUuid: string | null; existingIsPublic: boolean };
  /** 表紙の場面のすぐ下（本棚への導線）。 */
  shelfCta?: ReactNode;
  /** 共有の設定の下に並べるもの（作り直し）。 */
  children?: ReactNode;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const list = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * 持ち主の絵本ページ（/book/[bookId]）。本棚（/shelf）と同じ開き方をする:
 * 紙の地に表紙が1冊立ち、表紙（か ▶）を押すと表紙の矩形から紙が広がって
 * 詳細が開き、「よむ」でその紙の上で読む。
 */
export default function OwnerBookView({
  book,
  pages,
  editable,
  volumeLabel,
  shelfName,
  share,
  shelfCta,
  children,
}: Props) {
  const t = useTranslations("book.owner");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const locale = useLocale() as SupportedLocale;
  const router = useRouter();
  const reducedMotion = usePrefersReducedMotion();

  const [title, setTitle] = useState(book.title);
  // The reader is rebuilt every time the sheet opens, from these pages. Edits
  // saved while reading come back here, or reopening showed the old text and
  // the next save overwrote the earlier fix with it.
  const [currentPages, setCurrentPages] = useState(pages);
  // The share settings below can make the book public or private while the
  // page is open; the sheet's "likes & comments" link must follow.
  const [publicShareUuid, setPublicShareUuid] = useState(book.publicShareUuid);
  // The owner can swap the cover and page pictures for their own photos while
  // reading; the hero's cover and the next opening of the sheet must show them.
  const [cover, setCover] = useState({
    path: book.coverImagePath,
    uploaded: book.coverUploaded === true,
  });
  // null = closed. "reader" skips the details and opens the book to edit it.
  const [openTo, setOpenTo] = useState<"detail" | "reader" | null>(null);
  const open = openTo !== null;
  const rootRef = useRef<HTMLElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLButtonElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setTitle(book.title);
  }, [book.title]);
  useEffect(() => {
    setCurrentPages(pages);
  }, [pages]);
  useEffect(() => {
    setCover({ path: book.coverImagePath, uploaded: book.coverUploaded === true });
  }, [book.coverImagePath, book.coverUploaded]);
  useEffect(() => {
    setPublicShareUuid(book.publicShareUuid);
  }, [book.publicShareUuid]);

  // 縦スクロールバーの幅。100vw から引いて、紙の地を見えている幅ちょうどにする
  // （本棚と同じ。引かないと Windows で横に数 px スクロールできてしまう）。
  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const update = () => {
      // シートがスクロールを止めている間はスクロールバーが消えるが、body の右の
      // 余白で埋めているので、ここで 0 に書き換えると紙の地だけが横へずれる。
      if (document.documentElement.dataset.scrollLocked === "true") {
        return;
      }
      const width = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      root.style.setProperty("--sbw", `${width}px`);
    };
    update();
    window.addEventListener("resize", update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(document.documentElement);
    return () => {
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, []);

  const sheetBook: ArchiveBook = useMemo(
    () => ({
      id: book.id,
      title,
      authorName: book.authorName,
      isLatest: true,
      illustrationStyle: book.illustrationStyle,
      status: book.status,
      createdAt: book.createdAt,
      coverImagePath: cover.path,
      likeCount: 0,
      commentCount: 0,
      publicShareUuid,
    }),
    [book, title, publicShareUuid, cover.path]
  );

  const openSheet = useCallback(() => setOpenTo("detail"), []);
  // 「タイトル・本文を編集する」: 詳細を飛ばして、編集できるリーダーをすぐ開く。
  const openForEditing = useCallback(() => setOpenTo("reader"), []);

  // 閉じたら、開いたボタンへフォーカスを戻す。表紙（フォーカスできない）を押して
  // 開いたときは ▶ へ戻る。
  const handleClosed = useCallback(() => {
    const opener = openTo === "reader" ? editRef.current : ringRef.current;
    setOpenTo(null);
    opener?.focus({ preventScroll: true });
  }, [openTo]);

  // The sheet loads the pages each time it opens (closing sets its book to
  // null), so it always gets the latest saved text.
  const loadPages = useCallback(() => Promise.resolve(currentPages), [currentPages]);
  const handlePageSaved = useCallback((pageId: string, text: string) => {
    setCurrentPages((previous) =>
      previous.map((page) => (page.id === pageId ? { ...page, text } : page))
    );
  }, []);
  const handleCoverImageChanged = useCallback((change: OwnerImageChange) => {
    setCover({ path: change.imagePath, uploaded: change.uploaded });
  }, []);
  const handlePageImageChanged = useCallback(
    (pageId: string, change: OwnerImageChange) => {
      const first = currentPages[0];
      // A book without a dedicated cover shows its first page's picture on the
      // cover: keep the hero's cover in step when that picture changes.
      if (
        first?.id === pageId &&
        !cover.uploaded &&
        cover.path?.split("?")[0] === first.imagePath?.split("?")[0]
      ) {
        setCover({ path: change.imagePath, uploaded: false });
      }
      setCurrentPages((previous) =>
        previous.map((page) =>
          page.id === pageId
            ? {
                ...page,
                imagePath: change.imagePath,
                imageUploaded: change.uploaded,
              }
            : page
        )
      );
    },
    [currentPages, cover]
  );
  const readerOptions = useMemo(
    () => ({
      bookId: book.id,
      editable,
      onTitleSaved: setTitle,
      onPageSaved: handlePageSaved,
      coverUploaded: cover.uploaded,
      onPageImageChanged: handlePageImageChanged,
      onCoverImageChanged: handleCoverImageChanged,
    }),
    [book.id, editable, handlePageSaved, cover.uploaded, handlePageImageChanged, handleCoverImageChanged]
  );

  // Making the book public or private changes more than the link: whether it
  // stands on the shelf (the No. tag, the shelf CTA). The link follows at once;
  // the server page is re-read for the rest.
  const handleShareChange = useCallback(
    (link: { uuid: string; isPublic: boolean }) => {
      setPublicShareUuid(link.isPublic ? link.uuid : null);
      router.refresh();
    },
    [router]
  );

  const author = book.authorName;
  const styleLabel = isValidIllustrationStyle(book.illustrationStyle)
    ? pickText(ILLUSTRATION_STYLES[book.illustrationStyle].label, locale)
    : null;
  const dateLabel = format.dateTime(new Date(book.createdAt), { dateStyle: "medium" });
  const subLine = [volumeLabel ? `No.${volumeLabel}` : null, author].filter(Boolean).join(" / ");

  return (
    <>
      <section
        ref={rootRef}
        className={styles.root}
        aria-labelledby="owner-book-title"
        data-testid="owner-book"
        // The edit guide below the caption: the cover shrinks to keep it on the first screen.
        data-editable={editable ? "true" : undefined}
      >
        <div className={styles.grain} aria-hidden="true" />
        <p className={`${styles.kanji} ${styles.kanjiLeft}`} aria-hidden="true">
          {t("kanjiLeft")}
        </p>
        <p className={`${styles.kanji} ${styles.kanjiRight}`} aria-hidden="true">
          {t("kanjiRight")}
        </p>

        <header className={styles.topbar}>
          <p className={`${styles.lbl} ${styles.brand}`}>
            <span className={styles.brandName}>{shelfName ?? t("eyebrow")}</span>
            <span className={styles.brandLine} aria-hidden="true" />
            <span className={styles.brandSub}>{t("brand")}</span>
          </p>
        </header>

        <div className={styles.stage}>
          {/* 表紙そのものは飾り（題名は下の見出し、開く操作は ▶ のボタンが持つ）。
              押せば開くのはポインタで触る人のため。 */}
          <div
            ref={coverRef}
            className={styles.cover}
            aria-hidden="true"
            onClick={openSheet}
            data-testid="owner-book-cover"
          >
            <CoverFace
              title={title}
              coverImagePath={cover.path}
              authorName={author}
              volumeLabel={volumeLabel}
              cloth={clothPaletteFor(book.id)}
            />
          </div>
          <button
            ref={ringRef}
            type="button"
            className={styles.ring}
            onClick={openSheet}
            aria-label={t("openBook", { title })}
            data-testid="owner-book-open"
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1.5 0.8 11 6l-9.5 5.2z" fill="currentColor" />
            </svg>
          </button>
        </div>

        <div className={styles.caption}>
          <h1 id="owner-book-title" className={styles.captionTitle}>
            {title}
          </h1>
          {subLine && <p className={`${styles.lbl} ${styles.captionSub}`}>{subLine}</p>}
          <span className={styles.captionRule} aria-hidden="true" />
          <p className={styles.captionMeta}>
            {dateLabel}
            {styleLabel ? ` — ${styleLabel}` : ""}
          </p>
          <p className={`${styles.lbl} ${styles.hint}`}>{t("openHint")}</p>
        </div>

        {/* The title and text can be fixed only inside the reader (the cover's
            「タイトルを編集」, each page's 「本文を編集」), three steps away from
            here. Say so on the first screen, and offer the way straight in. */}
        {editable && (
          <div className={styles.editGuide}>
            <button
              ref={editRef}
              type="button"
              className={styles.editButton}
              onClick={openForEditing}
              data-testid="owner-book-edit"
            >
              <PencilIcon size={16} />
              {t("editButton")}
            </button>
            <p className={styles.editNote}>{t("editNote")}</p>
          </div>
        )}
      </section>

      {/* The settings below sit under the title (h1); the share and regenerate
          cards carry h3 headings, so the outline needs this h2 between them. */}
      <h2 className="sr-only">{t("settingsHeading")}</h2>
      {shelfCta}
      {editable && (
        <div className="mt-6">
          <ShareDialog
            bookId={book.id}
            existingUuid={share.existingUuid}
            existingIsPublic={share.existingIsPublic}
            onChange={handleShareChange}
          />
        </div>
      )}
      {children}

      <div className="mt-8 flex justify-center">
        <a href="/library" className="btn-secondary">
          {tCommon("myLibrary")}
        </a>
      </div>

      <BookDetailSheet
        book={open ? sheetBook : null}
        volumeLabel={volumeLabel}
        brandName={shelfName ?? t("eyebrow")}
        reducedMotion={reducedMotion}
        showReactions={false}
        pagesViaShareLink={false}
        getOriginRect={() => coverRef.current?.getBoundingClientRect() ?? null}
        loadPages={loadPages}
        onClosed={handleClosed}
        readerOptions={readerOptions}
        openInReader={openTo === "reader"}
      />
    </>
  );
}
