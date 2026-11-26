"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import ShelfJoinCta from "@/components/ShelfJoinCta";
import ShelfAccessibleList from "@/components/shelf3d/ShelfAccessibleList";
import { readApiResponse } from "@/lib/clientApi";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import { pickText, type SupportedLocale } from "@/lib/i18n";
import { getReadBookIds, markBookAsRead } from "@/lib/readBooks";
import { rulerFraction, smoothstep } from "@/lib/shelfArc/geometry";
import { isValidIllustrationStyle } from "@/lib/validation";
import type { ApiResponse, PageData, ShareData } from "@/types";
import ArcCursor from "./ArcCursor";
import ArcStage, { type ArcFrame, type ArcStageHandle } from "./ArcStage";
import BookDetailSheet from "./BookDetailSheet";
import MaskSwap from "./MaskSwap";
import VolumeRuler from "./VolumeRuler";
import styles from "./shelfArchive.module.css";
import { orderShelfBooks, volumeNumber, type ArchiveBook } from "./types";

interface Props {
  shelfName: string;
  books: ArchiveBook[];
  joinHref: string;
  shareUuid: string;
  isOwner?: boolean;
  shelfId?: string;
  inProgressCount?: number;
  /** ページの取り方を差し替える（DB なしの QA ページ用）。未指定なら公開共有 API。 */
  loadPages?: (book: ArchiveBook) => Promise<PageData[]>;
}

const LONG_TITLE = 16;

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

function ArrowIcon({ direction }: { direction: -1 | 1 }) {
  return (
    <svg viewBox="0 0 24 12" fill="none" stroke="currentColor" strokeWidth={1.2} aria-hidden="true">
      <path d={direction === -1 ? "M6 1L1 6l5 5M1 6h23" : "M18 1l5 5-5 5M23 6H0"} />
    </svg>
  );
}

/**
 * みんなの本棚（/shelf/[shareUuid]）。紙の地に、浅いお椀状に曲がった棚へ
 * 背表紙を並べ、中央の1冊だけが表紙を向ける。表紙を押すと紙が広がって詳細が開き、
 * そのまま絵本を読める。
 */
export default function ShelfArchive({
  shelfName,
  books,
  joinHref,
  shareUuid,
  isOwner = false,
  shelfId,
  inProgressCount = 0,
  loadPages: loadPagesOverride,
}: Props) {
  const t = useTranslations("shelfView");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const locale = useLocale() as SupportedLocale;
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const compact = useMediaQuery("(max-width: 767px)");

  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(() => new Set());
  const ordered = useMemo(
    () => orderShelfBooks(books.filter((book) => !removedIds.has(book.id))),
    [books, removedIds]
  );
  const count = ordered.length;

  // 最初はまん中の巻を正面に出す。端（最新や最古）から始めると、棚の片側が
  // 題名のない本だけになり「まだ埋まっていない棚」に見える。
  const [initialIndex] = useState(() => Math.max(0, Math.floor((books.length - 1) / 2)));
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [direction, setDirection] = useState(1);
  const [announcement, setAnnouncement] = useState("");
  const [detailBook, setDetailBook] = useState<ArchiveBook | null>(null);
  const [readIds, setReadIds] = useState<string[] | null>(null);
  const [removing, setRemoving] = useState(false);
  // どの本を外そうとして失敗したか。別の本のシートに出さないよう組で持つ。
  const [removeError, setRemoveError] = useState<{ bookId: string; message: string } | null>(null);

  const rootRef = useRef<HTMLElement>(null);
  const emptyRef = useRef<HTMLElement>(null);
  const stageRef = useRef<ArcStageHandle>(null);
  const ringRef = useRef<HTMLButtonElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const coverHotRef = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const pagesCache = useRef(new Map<string, PageData[]>());

  useEffect(() => {
    setReadIds(getReadBookIds());
  }, []);

  // 縦スクロールバーの幅。100vw から引いて、棚を見えている幅ちょうどにする。
  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const update = () => {
      // 詳細シートがスクロールを止めている間はスクロールバーが消えるが、body の
      // 右の余白で埋めているので、ここで 0 に書き換えると棚だけが横へずれる。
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

  const active = Math.min(activeIndex, Math.max(0, count - 1));
  const activeBook = ordered[active] ?? null;
  // 非同期の処理（除名の応答）から「いま開いている本」を読むための写し。
  const detailRef = useRef<ArchiveBook | null>(null);
  detailRef.current = detailBook;

  // 最後の1冊を外して棚が空になったら、空の案内へフォーカスを移す
  // （棚もシートも消えるので、放っておくとフォーカスが body に落ちる）。
  const hadBooks = useRef(count > 0);
  useEffect(() => {
    if (count === 0 && hadBooks.current) {
      emptyRef.current?.focus({ preventScroll: true });
    }
    hadBooks.current = count > 0;
  }, [count]);
  const readSet = useMemo(() => new Set(readIds ?? []), [readIds]);
  const detailOpen = detailBook !== null;
  const detailIndex = detailBook ? ordered.findIndex((book) => book.id === detailBook.id) : -1;

  const handleActiveChange = useCallback(
    (index: number, nextDirection: number) => {
      setActiveIndex(index);
      setDirection(nextDirection === 0 ? 1 : nextDirection);
      const book = ordered[index];
      if (book) {
        setAnnouncement(t("shelf3d.selectedAnnouncement", { title: book.title }));
      }
    },
    [ordered, t]
  );

  const handleFrame = useCallback(
    ({ position, target }: ArcFrame) => {
      const ring = ringRef.current;
      if (ring) {
        const settle = detailOpen ? 0 : smoothstep(Math.max(0, 1 - Math.abs(target - position) * 3));
        ring.style.transform = `scale(${settle.toFixed(3)})`;
      }
      const dot = dotRef.current;
      if (dot) {
        dot.style.left = `${(rulerFraction(position, count) * 100).toFixed(3)}%`;
      }
    },
    [count, detailOpen]
  );

  const openDetail = useCallback(
    (index: number) => {
      const book = ordered[index];
      if (!book) {
        return;
      }
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      stageRef.current?.goTo(index);
      setRemoveError(null);
      setDetailBook(book);
    },
    [ordered]
  );

  const handleClosed = useCallback(() => {
    setDetailBook(null);
    const opener = openerRef.current;
    openerRef.current = null;
    // 開いたボタンへフォーカスを戻す。消えていたら棚へ。
    if (opener && opener.isConnected && opener !== document.body) {
      opener.focus({ preventScroll: true });
    } else {
      stageRef.current?.focus();
    }
  }, []);

  const loadPages = useCallback(
    async (book: ArchiveBook): Promise<PageData[]> => {
      const cached = pagesCache.current.get(book.id);
      if (cached) {
        return cached;
      }
      let pages: PageData[];
      if (loadPagesOverride) {
        pages = await loadPagesOverride(book);
      } else {
        if (!book.publicShareUuid) {
          throw new Error(t("card.sharePreparing"));
        }
        let json: ApiResponse<ShareData>;
        try {
          const response = await fetch(`/api/share/${book.publicShareUuid}`);
          json = (await readApiResponse(response)) as ApiResponse<ShareData>;
        } catch {
          throw new Error(tCommon("errors.network"));
        }
        if (!json.success) {
          // HTML のエラーページには文言が無い。黙って失敗させない。
          throw new Error(json.error ?? t("card.loadFailed"));
        }
        pages = json.data.book.pages.map((page) => ({
          id: page.id,
          pageIndex: page.pageIndex,
          text: page.text,
          imagePath: page.imagePath,
          imageStatus: page.imageStatus,
          imageUploaded: page.imageUploaded,
        }));
      }
      pagesCache.current.set(book.id, pages);
      return pages;
    },
    [loadPagesOverride, t, tCommon]
  );

  const handleRead = useCallback((book: ArchiveBook) => {
    markBookAsRead(book.id);
    setReadIds(getReadBookIds());
  }, []);

  const handleRemove = useCallback(
    async (book: ArchiveBook) => {
      if (!shelfId) {
        return;
      }
      setRemoving(true);
      setRemoveError(null);
      try {
        const response = await fetch(`/api/shelves/${shelfId}/books/${book.id}`, { method: "DELETE" });
        const json = await readApiResponse(response);
        if (!json.success) {
          setRemoveError({ bookId: book.id, message: json.error || t("remove.failed") });
          return;
        }
        setRemovedIds((previous) => new Set(previous).add(book.id));
        // 応答を待つあいだに別の本を開いていたら、そちらのシートは閉じない。
        if (detailRef.current?.id === book.id) {
          openerRef.current = null;
          setDetailBook(null);
          // 棚が残っていれば棚へ。最後の1冊だったら空の案内（下の effect）へ。
          stageRef.current?.focus();
        }
      } catch {
        setRemoveError({ bookId: book.id, message: tCommon("errors.network") });
      } finally {
        setRemoving(false);
      }
    },
    [shelfId, t, tCommon]
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || detailOpen) {
      return;
    }
    switch (event.key) {
      case "ArrowRight":
        event.preventDefault();
        stageRef.current?.step(1);
        break;
      case "ArrowLeft":
        event.preventDefault();
        stageRef.current?.step(-1);
        break;
      case "Home":
        event.preventDefault();
        stageRef.current?.goTo(0);
        break;
      case "End":
        event.preventDefault();
        stageRef.current?.goTo(count - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        openDetail(active);
        break;
      default:
        break;
    }
  };

  if (!activeBook) {
    // 幹事が最後の1冊を外した直後。ページの h1 はここが持っている（案内カードは
    // サーバー側で h2 に決めてある）ので、空にせず棚の名前と案内を残す。
    return (
      <section
        ref={emptyRef}
        tabIndex={-1}
        className="rounded-3xl border border-line bg-paper-deep px-6 py-10 text-center outline-none"
        data-testid="shelf-archive-empty"
      >
        <h1 className="app-display text-2xl text-ink">{shelfName}</h1>
        <p className="mt-3 font-bold text-ink">{t("empty.title")}</p>
        <p className="mt-1 text-sm text-ink-2">{t("empty.description")}</p>
        <ShelfJoinCta href={joinHref} className="btn-primary mt-5 inline-flex" shareUuid={shareUuid} location="shelf_hero_empty">
          {t("archive.addBook")}
        </ShelfJoinCta>
      </section>
    );
  }

  const author = activeBook.authorName || t("card.anonymous");
  const styleLabel = isValidIllustrationStyle(activeBook.illustrationStyle)
    ? pickText(ILLUSTRATION_STYLES[activeBook.illustrationStyle].label, locale)
    : null;
  const dateLabel = format.dateTime(new Date(activeBook.createdAt), { dateStyle: "medium" });
  const unread = readIds !== null && !readSet.has(activeBook.id);
  const swapKey = activeBook.id;

  return (
    <>
      <section
        ref={rootRef}
        className={styles.root}
        data-shelf-archive=""
        aria-labelledby="shelf-archive-title"
        data-testid="shelf-archive"
      >
        <div className={styles.grain} aria-hidden="true" />

        <header className={styles.topbar}>
          <h1 id="shelf-archive-title" className={`${styles.lbl} ${styles.brand}`}>
            <span className={styles.brandName}>{shelfName}</span>
            <span className={styles.brandLine} aria-hidden="true" />
            <span className={styles.brandSub}>{t("archive.eyebrow")}</span>
          </h1>
          <div className={styles.topActions}>
            <span className={`${styles.lbl} ${styles.count}`}>{t("archive.bookCount", { count })}</span>
            <ShelfJoinCta
              href={joinHref}
              className={`${styles.lbl} ${styles.join}`}
              shareUuid={shareUuid}
              location="shelf_hero"
            >
              <span aria-hidden="true">＋</span>
              {t("archive.addBook")}
            </ShelfJoinCta>
          </div>
        </header>

        <p className={`${styles.kanji} ${styles.kanjiLeft}`} aria-hidden="true">
          {t("archive.kanjiLeft")}
        </p>
        <p className={`${styles.kanji} ${styles.kanjiRight}`} aria-hidden="true">
          {t("archive.kanjiRight")}
        </p>
        <div className={styles.floor} aria-hidden="true" />

        <ArcStage
          ref={stageRef}
          books={ordered}
          initialIndex={initialIndex}
          reducedMotion={reducedMotion}
          paused={detailOpen}
          label={t("archive.stageLabel", { shelfName })}
          brand={t("card.brand")}
          anonymous={t("card.anonymous")}
          coverHotRef={coverHotRef}
          onActiveChange={handleActiveChange}
          onOpen={openDetail}
          onFrame={handleFrame}
          onKeyDown={handleKeyDown}
        />

        <button
          ref={ringRef}
          type="button"
          className={styles.ring}
          onClick={() => openDetail(active)}
          aria-label={t("archive.openBook", { title: activeBook.title })}
          data-testid="shelf-archive-open"
        >
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M1.5 0.8 11 6l-9.5 5.2z" fill="currentColor" />
          </svg>
        </button>

        <div className={styles.caption} data-testid="shelf-archive-caption">
          <MaskSwap
            swapKey={swapKey}
            direction={direction}
            reducedMotion={reducedMotion}
            className={styles.captionTitleMask}
            itemClassName={`${styles.captionTitle} ${activeBook.title.length > LONG_TITLE ? styles.captionTitleLong : ""}`}
          >
            {activeBook.title}
          </MaskSwap>
          <MaskSwap
            swapKey={swapKey}
            direction={direction}
            reducedMotion={reducedMotion}
            itemClassName={`${styles.lbl} ${styles.captionSub}`}
          >
            No.{volumeNumber(active)} / {author}
          </MaskSwap>
          <span className={styles.captionRule} aria-hidden="true" />
          <MaskSwap
            swapKey={swapKey}
            direction={direction}
            reducedMotion={reducedMotion}
            itemClassName={styles.captionMeta}
          >
            {dateLabel}
            {styleLabel ? ` — ${styleLabel}` : ""}
            {unread && (
              <>
                {" "}
                <span className={`${styles.lbl} ${styles.unread}`}>{t("card.unread")}</span>
              </>
            )}
          </MaskSwap>
        </div>

        <button
          type="button"
          className={`${styles.arrow} ${styles.arrowPrev}`}
          onClick={() => stageRef.current?.step(-1)}
          disabled={active <= 0}
          aria-label={t("shelf3d.previousBook")}
          data-testid="shelf-archive-prev"
        >
          <ArrowIcon direction={-1} />
        </button>
        <button
          type="button"
          className={`${styles.arrow} ${styles.arrowNext}`}
          onClick={() => stageRef.current?.step(1)}
          disabled={active >= count - 1}
          aria-label={t("shelf3d.nextBook")}
          data-testid="shelf-archive-next"
        >
          <ArrowIcon direction={1} />
        </button>

        {count > 1 && (
          <VolumeRuler
            ref={dotRef}
            count={count}
            activeIndex={active}
            label={t("archive.rulerLabel")}
            valueText={t("archive.rulerValue", { number: volumeNumber(active), title: activeBook.title })}
            onSelect={(index) => stageRef.current?.goTo(index)}
          />
        )}

        <footer className={styles.footer}>
          <span className={styles.lbl}>
            {inProgressCount > 0
              ? t("archive.footerWithProgress", { count, inProgress: inProgressCount })
              : t("archive.bookCount", { count })}
          </span>
          <span className={`${styles.lbl} ${styles.footerHint}`}>
            {compact ? t("archive.hintTouch") : t("archive.hint")}
          </span>
        </footer>

        <ArcCursor
          rootRef={rootRef}
          coverHotRef={coverHotRef}
          reducedMotion={reducedMotion}
          disabled={detailOpen}
          label={t("archive.cursorOpen")}
          subLabel={t("archive.cursorOpenSub")}
        />

        <p className="sr-only" role="status" aria-live="polite" data-testid="shelf-archive-announce">
          {announcement}
        </p>
      </section>

      <ShelfAccessibleList books={ordered} readSet={readSet} />

      <BookDetailSheet
        book={detailBook}
        volumeLabel={volumeNumber(Math.max(0, detailIndex))}
        brandName={shelfName}
        reducedMotion={reducedMotion}
        unread={detailBook !== null && readIds !== null && !readSet.has(detailBook.id)}
        canManage={Boolean(isOwner && shelfId)}
        removing={removing}
        removeError={removeError && detailBook && removeError.bookId === detailBook.id ? removeError.message : null}
        getOriginRect={() => stageRef.current?.coverRect() ?? null}
        loadPages={loadPages}
        onRead={handleRead}
        onRemove={(book) => void handleRemove(book)}
        onClosed={handleClosed}
      />
    </>
  );
}
