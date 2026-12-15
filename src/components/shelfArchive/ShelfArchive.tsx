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
import {
  ALL_SHELF_GROUPS_ID,
  appendShelfGroupQuery,
  buildShelfGroupTabs,
  filterBooksByShelfGroup,
  shelfGroupTabId,
} from "@/lib/shelfGroups";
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
  /** 実本棚の参加リンク。demo モードでは省略可（省略時は追加ボタンを出さない）。 */
  joinHref?: string;
  shareUuid?: string;
  isOwner?: boolean;
  shelfId?: string;
  inProgressCount?: number;
  /** 幹事が設定したクラス・グループ一覧。空ならタブを出さない。 */
  groups?: readonly string[];
  /** URL の ?group= で初期選択するクラス名。 */
  initialGroup?: string | null;
  /** ページの取り方を差し替える（DB なしの QA ページ・LP デモ用）。未指定なら公開共有 API。 */
  loadPages?: (book: ArchiveBook) => Promise<PageData[]>;
  /**
   * 見本の棚として出す（LP 用）: 渡された順に並べ、参加ボタン・共有リンク・
   * いいね/コメント数・未読・既読の記録を出さず、見出しを h1 にしない。
   */
  demo?: boolean;
  /** 画面全幅（100vw）ではなく、親要素の幅と高さに収める。 */
  embedded?: boolean;
  /** 一定間隔（ms）で次の本へ自動で送る。操作・ホバー・詳細表示中・画面外・reduced-motion では止まる。 */
  autoAdvanceMs?: number;
  /** 埋め込み時の高さなどを差し替えるクラス名。 */
  className?: string;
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
  groups = [],
  initialGroup = null,
  loadPages: loadPagesOverride,
  demo = false,
  embedded = false,
  autoAdvanceMs,
  className,
}: Props) {
  const t = useTranslations("shelfView");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const locale = useLocale() as SupportedLocale;
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const compact = useMediaQuery("(max-width: 767px)");

  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(() => new Set());
  const remainingBooks = useMemo(
    () => books.filter((book) => !removedIds.has(book.id)),
    [books, removedIds]
  );

  const groupTabs = useMemo(
    () =>
      demo
        ? []
        : buildShelfGroupTabs(groups, remainingBooks, {
            all: t("archive.groupAll"),
            ungrouped: t("archive.groupOther"),
          }),
    [demo, groups, remainingBooks, t]
  );

  // Holds a tab id (namespaced), never a raw class name: see shelfGroups.ts.
  const [selectedGroup, setSelectedGroup] = useState<string>(() => {
    const trimmed = initialGroup?.trim();
    if (trimmed && groups.includes(trimmed)) {
      return shelfGroupTabId(trimmed);
    }
    return ALL_SHELF_GROUPS_ID;
  });

  const activeGroupTab = useMemo(() => {
    if (groupTabs.length === 0) {
      return null;
    }
    return groupTabs.find((tab) => tab.id === selectedGroup) ?? groupTabs[0];
  }, [groupTabs, selectedGroup]);

  const effectiveGroupId = activeGroupTab?.id ?? ALL_SHELF_GROUPS_ID;

  const ordered = useMemo(() => {
    const scoped =
      groupTabs.length > 0
        ? filterBooksByShelfGroup(remainingBooks, effectiveGroupId)
        : remainingBooks;
    // 見本の棚（LP）は渡された順（見せたい順）に並べる。
    return demo ? scoped : orderShelfBooks(scoped);
  }, [demo, effectiveGroupId, groupTabs.length, remainingBooks]);
  const count = ordered.length;

  // 最初はまん中の巻を正面に出す。端（最新や最古）から始めると、棚の片側が
  // 題名のない本だけになり「まだ埋まっていない棚」に見える。
  const middleIndex = Math.max(0, Math.floor((count - 1) / 2));
  const [activeIndex, setActiveIndex] = useState(middleIndex);
  const [direction, setDirection] = useState(1);
  const [announcement, setAnnouncement] = useState("");
  const [detailBook, setDetailBook] = useState<ArchiveBook | null>(null);
  const [readIds, setReadIds] = useState<string[] | null>(null);
  const [removing, setRemoving] = useState(false);
  // どの本を外そうとして失敗したか。別の本のシートに出さないよう組で持つ。
  const [removeError, setRemoveError] = useState<{ bookId: string; message: string } | null>(null);
  const [interacted, setInteracted] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [pointerHover, setPointerHover] = useState(false);

  const rootRef = useRef<HTMLElement>(null);
  const groupBarRef = useRef<HTMLDivElement>(null);
  const emptyRef = useRef<HTMLElement>(null);
  const stageRef = useRef<ArcStageHandle>(null);
  const ringRef = useRef<HTMLButtonElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const coverHotRef = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const pagesCache = useRef(new Map<string, PageData[]>());
  const autoDirectionRef = useRef<1 | -1>(1);
  const autoSteppedRef = useRef(false);

  const markInteracted = useCallback(() => setInteracted(true), []);

  useEffect(() => {
    // 見本の棚は既読を読まない（本物の棚の未読表示と切り離す）。
    if (!demo) {
      setReadIds(getReadBookIds());
    }
  }, [demo]);

  // 本の一覧が丸ごと差し替わったとき（LP でクラスを切り替えたとき）や
  // 実本棚でクラス・グループタブを切り替えたとき、開いているシートを閉じて中央から見せる。
  const bookIdsKey = useMemo(() => ordered.map((book) => book.id).join("|"), [ordered]);
  const previousIdsRef = useRef<string[]>(ordered.map((book) => book.id));
  const previousGroupRef = useRef<string>(effectiveGroupId);
  useEffect(() => {
    const ids = bookIdsKey ? bookIdsKey.split("|") : [];
    const prevSet = new Set(previousIdsRef.current);
    const groupChanged = previousGroupRef.current !== effectiveGroupId;
    const replaced = previousIdsRef.current.length > 0 && ids.length > 0 && !ids.some((id) => prevSet.has(id));
    previousIdsRef.current = ids;
    previousGroupRef.current = effectiveGroupId;
    if (!replaced && !groupChanged) {
      return;
    }
    setDetailBook(null);
    setRemoveError(null);
    setActiveIndex(middleIndex);
    setDirection(1);
    autoDirectionRef.current = 1;
  }, [bookIdsKey, effectiveGroupId, middleIndex]);

  // 縦スクロールバーの幅。100vw から引いて、棚を見えている幅ちょうどにする（全幅表示のときだけ）。
  useEffect(() => {
    if (embedded) {
      return;
    }
    const update = () => {
      // 詳細シートがスクロールを止めている間はスクロールバーが消えるが、body の
      // 右の余白で埋めているので、ここで 0 に書き換えると棚だけが横へずれる。
      if (document.documentElement.dataset.scrollLocked === "true") {
        return;
      }
      const width = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      rootRef.current?.style.setProperty("--sbw", `${width}px`);
      groupBarRef.current?.style.setProperty("--sbw", `${width}px`);
      emptyRef.current?.style.setProperty("--sbw", `${width}px`);
    };
    update();
    window.addEventListener("resize", update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(document.documentElement);
    return () => {
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [embedded, effectiveGroupId, count]);

  // 自動送りを使うときは、画面外に出たら止める。
  useEffect(() => {
    if (!autoAdvanceMs || autoAdvanceMs <= 0) {
      return;
    }
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setOnScreen(entry.isIntersecting),
      { rootMargin: "80px" }
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [autoAdvanceMs]);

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
  // 自動送りが動いている間は、送るたびの読み上げを抑える（WCAG 2.2.2 向けに止めるボタンも出す）。
  const autoplaying = Boolean(
    autoAdvanceMs && autoAdvanceMs > 0 && !interacted && !reducedMotion && !detailOpen && count > 1
  );
  const autoplayingRef = useRef(autoplaying);
  autoplayingRef.current = autoplaying;

  const stopAutoplay = useCallback(() => {
    autoplayingRef.current = false;
    markInteracted();
  }, [markInteracted]);

  // LP のデモ用: 本物の棚と同じ動きで 1 冊ずつめくる（端に着いたら折り返す）。
  useEffect(() => {
    if (!autoplaying || !onScreen || pointerHover || !autoAdvanceMs) {
      return;
    }
    const delay = autoSteppedRef.current ? autoAdvanceMs : Math.min(autoAdvanceMs, 1400);
    const timer = window.setTimeout(() => {
      autoSteppedRef.current = true;
      let nextDir = autoDirectionRef.current;
      if (active >= count - 1) {
        nextDir = -1;
      } else if (active <= 0) {
        nextDir = 1;
      }
      autoDirectionRef.current = nextDir;
      stageRef.current?.goTo(active + nextDir);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [active, autoAdvanceMs, autoplaying, count, onScreen, pointerHover]);

  const handleActiveChange = useCallback(
    (index: number, nextDirection: number) => {
      setActiveIndex(index);
      setDirection(nextDirection === 0 ? 1 : nextDirection);
      const book = ordered[index];
      if (book && !autoplayingRef.current) {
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
      stopAutoplay();
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      stageRef.current?.goTo(index);
      setRemoveError(null);
      setDetailBook(book);
    },
    [ordered, stopAutoplay]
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

  const handleRead = useCallback(
    (book: ArchiveBook) => {
      if (demo) {
        return;
      }
      markBookAsRead(book.id);
      setReadIds(getReadBookIds());
    },
    [demo]
  );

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
        stopAutoplay();
        stageRef.current?.step(1);
        break;
      case "ArrowLeft":
        event.preventDefault();
        stopAutoplay();
        stageRef.current?.step(-1);
        break;
      case "Home":
        event.preventDefault();
        stopAutoplay();
        stageRef.current?.goTo(0);
        break;
      case "End":
        event.preventDefault();
        stopAutoplay();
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

  const handleSelectGroup = useCallback(
    (nextGroupId: string) => {
      stopAutoplay();
      setSelectedGroup(nextGroupId);
      if (typeof window !== "undefined" && !demo) {
        const url = new URL(window.location.href);
        // The URL carries the class name, never the internal tab id.
        const nextGroupName = groupTabs.find((tab) => tab.id === nextGroupId)?.groupName ?? null;
        if (nextGroupName === null) {
          url.searchParams.delete("group");
        } else {
          url.searchParams.set("group", nextGroupName);
        }
        window.history.replaceState(null, "", url.toString());
      }
    },
    [demo, groupTabs, stopAutoplay]
  );

  const activeNamedGroup = activeGroupTab?.groupName ?? null;
  const effectiveJoinHref = joinHref ? appendShelfGroupQuery(joinHref, activeNamedGroup) : undefined;

  const groupBar =
    groupTabs.length > 0 ? (
      <div
        ref={groupBarRef}
        className={[styles.groupBar, embedded ? styles.groupBarEmbedded : ""].filter(Boolean).join(" ")}
        data-testid="shelf-archive-groups"
      >
        <div
          className={styles.groupBarInner}
          role="group"
          aria-label={t("archive.groupFilterLabel")}
        >
          {groupTabs.map((tab) => {
            const activeTab = tab.id === effectiveGroupId;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeTab}
                onClick={() => handleSelectGroup(tab.id)}
                className={[styles.groupTab, activeTab ? styles.groupTabActive : ""].filter(Boolean).join(" ")}
              >
                <span>{tab.label}</span>
                <span className={styles.groupTabCount}>
                  {t("archive.groupBookCount", { count: tab.count })}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    ) : null;

  if (!activeBook) {
    // 幹事が最後の1冊を外した直後、または選択したクラスにまだ絵本が無いとき。
    // ページの h1 はここが持っている（案内カードはサーバー側で h2）ので見出しを残す。
    const EmptyHeading = demo ? "p" : "h1";
    const isEmptyNamedGroup = Boolean(activeNamedGroup && remainingBooks.length > 0);
    return (
      <>
        {groupBar}
        <section
          ref={emptyRef}
          tabIndex={-1}
          className={
            isEmptyNamedGroup
              ? `${styles.groupEmpty} outline-none`
              : "rounded-3xl border border-line bg-paper-deep px-6 py-10 text-center outline-none"
          }
          data-testid="shelf-archive-empty"
        >
          <EmptyHeading className="app-display text-2xl text-ink">{shelfName}</EmptyHeading>
          <p className="mt-3 font-bold text-ink">
            {isEmptyNamedGroup && activeNamedGroup
              ? t("archive.groupEmptyTitle", { groupName: activeNamedGroup })
              : t("empty.title")}
          </p>
          <p className="mt-1 text-sm text-ink-2">
            {isEmptyNamedGroup ? t("archive.groupEmptyDescription") : t("empty.description")}
          </p>
          {!demo && effectiveJoinHref && shareUuid && (
            <ShelfJoinCta
              href={effectiveJoinHref}
              className="btn-primary mt-5 inline-flex"
              shareUuid={shareUuid}
              location="shelf_hero_empty"
            >
              {isEmptyNamedGroup && activeNamedGroup
                ? t("archive.groupAddBook", { groupName: activeNamedGroup })
                : t("archive.addBook")}
            </ShelfJoinCta>
          )}
        </section>
      </>
    );
  }

  const author = activeBook.authorName || t("card.anonymous");
  const styleLabel = isValidIllustrationStyle(activeBook.illustrationStyle)
    ? pickText(ILLUSTRATION_STYLES[activeBook.illustrationStyle].label, locale)
    : null;
  const dateLabel = demo ? null : format.dateTime(new Date(activeBook.createdAt), { dateStyle: "medium" });
  const unread = !demo && readIds !== null && !readSet.has(activeBook.id);
  const swapKey = activeBook.id;
  const BrandTag = demo ? "p" : "h1";
  const liveMetaPrefix = [activeBook.groupName, dateLabel].filter(Boolean).join(" · ");
  const metaText = demo
    ? [activeBook.subtitle, styleLabel].filter(Boolean).join(" — ")
    : `${liveMetaPrefix}${styleLabel ? ` — ${styleLabel}` : ""}`;

  return (
    <>
      {groupBar}
      <section
        ref={rootRef}
        className={[styles.root, embedded ? styles.embedded : "", className ?? ""].filter(Boolean).join(" ")}
        data-shelf-archive=""
        data-shelf-archive-mode={demo ? "demo" : "live"}
        aria-labelledby={demo ? undefined : "shelf-archive-title"}
        aria-label={demo ? shelfName : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") {
            setPointerHover(true);
          }
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") {
            setPointerHover(false);
          }
        }}
        data-testid="shelf-archive"
      >
        <div className={styles.grain} aria-hidden="true" />

        <header className={styles.topbar}>
          <BrandTag id={demo ? undefined : "shelf-archive-title"} className={`${styles.lbl} ${styles.brand}`}>
            <span className={styles.brandName}>{shelfName}</span>
            <span className={styles.brandLine} aria-hidden="true" />
            <span className={styles.brandSub}>{activeNamedGroup ?? t("archive.eyebrow")}</span>
          </BrandTag>
          <div className={styles.topActions}>
            <span className={`${styles.lbl} ${styles.count}`}>{t("archive.bookCount", { count })}</span>
            {!demo && effectiveJoinHref && shareUuid && (
              <ShelfJoinCta
                href={effectiveJoinHref}
                className={`${styles.lbl} ${styles.join}`}
                shareUuid={shareUuid}
                location="shelf_hero"
              >
                <span aria-hidden="true">＋</span>
                {t("archive.addBook")}
              </ShelfJoinCta>
            )}
            {autoplaying && (
              <button
                type="button"
                className={`${styles.lbl} ${styles.stopAutoplay}`}
                onClick={stopAutoplay}
                data-testid="shelf-archive-stop-autoplay"
              >
                {t("shelf3d.stopAutoplay")}
              </button>
            )}
          </div>
        </header>

        {/* The vertical kanji bookends are Japanese lettering by design; English
            readers get the shelf without them rather than untranslated text. */}
        {locale === "ja" && (
          <>
            <p className={`${styles.kanji} ${styles.kanjiLeft}`} aria-hidden="true">
              {t("archive.kanjiLeft")}
            </p>
            <p className={`${styles.kanji} ${styles.kanjiRight}`} aria-hidden="true">
              {t("archive.kanjiRight")}
            </p>
          </>
        )}
        <div className={styles.floor} aria-hidden="true" />

        <ArcStage
          key={effectiveGroupId}
          ref={stageRef}
          books={ordered}
          initialIndex={middleIndex}
          reducedMotion={reducedMotion}
          paused={detailOpen}
          label={t("archive.stageLabel", { shelfName })}
          brand={t("card.brand")}
          anonymous={t("card.anonymous")}
          coverHotRef={coverHotRef}
          onActiveChange={handleActiveChange}
          onOpen={openDetail}
          onFrame={handleFrame}
          onUserInteract={stopAutoplay}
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
            {metaText}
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
          onClick={() => {
            stopAutoplay();
            stageRef.current?.step(-1);
          }}
          disabled={active <= 0}
          aria-label={t("shelf3d.previousBook")}
          data-testid="shelf-archive-prev"
        >
          <ArrowIcon direction={-1} />
        </button>
        <button
          type="button"
          className={`${styles.arrow} ${styles.arrowNext}`}
          onClick={() => {
            stopAutoplay();
            stageRef.current?.step(1);
          }}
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
            onSelect={(index) => {
              stopAutoplay();
              stageRef.current?.goTo(index);
            }}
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
          subLabel={locale === "ja" ? t("archive.cursorOpenSub") : undefined}
        />

        <p className="sr-only" role="status" aria-live="polite" data-testid="shelf-archive-announce">
          {announcement}
        </p>
      </section>

      <ShelfAccessibleList
        books={ordered}
        readSet={readSet}
        demo={demo}
        navLabel={demo ? `${shelfName} — ${t("shelf3d.listTitle")}` : undefined}
      />

      <BookDetailSheet
        book={detailBook}
        volumeLabel={volumeNumber(Math.max(0, detailIndex))}
        brandName={shelfName}
        reducedMotion={reducedMotion}
        unread={!demo && detailBook !== null && readIds !== null && !readSet.has(detailBook.id)}
        showReactions={!demo}
        pagesViaShareLink={!demo}
        demo={demo}
        canManage={!demo && Boolean(isOwner && shelfId)}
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
