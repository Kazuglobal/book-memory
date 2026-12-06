"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import ShelfBookGrid from "@/components/ShelfBookGrid";
import ShelfJoinCta from "@/components/ShelfJoinCta";
import { getReadBookIds, markBookAsRead } from "@/lib/readBooks";
import { sortShelfBooks, type ShelfSortKey } from "@/lib/shelfSort";
import type { ApiResponse, BookSummary, PageData, ShareData } from "@/types";
import { spreadCount } from "@/lib/shelf3d/spreads";
import ShelfAccessibleList from "./ShelfAccessibleList";
import ShelfHud from "./ShelfHud";
import ShelfInlineReader from "./ShelfInlineReader";
import ShelfSelectionDetails from "./ShelfSelectionDetails";
import type { ReaderControls } from "./OpenBook";
import type { ShelfControls } from "./ShelfScene";
import type { PageSource } from "./usePageFaces";
import { readApiResponse } from "@/lib/clientApi";

// three.js は初回ロードが重く、window 前提のコードを含むので
// クライアント側でだけ読む。棚ページはLINEから携帯で開かれるので
// ここをケチると体感が一気に悪くなる。
const ShelfCanvas = dynamic(() => import("./ShelfCanvas"), {
  ssr: false,
  loading: () => null,
});

export type Shelf3DCard = BookSummary & { publicShareUuid?: string | null };

interface Props {
  shelfName: string;
  books: Shelf3DCard[];
  joinHref?: string;
  shareUuid?: string;
  inProgressAuthors?: string[];
  isOwner?: boolean;
  shelfId?: string;
  // --- LP のデモ用（未指定なら /shelf の動作そのまま） -----------------------
  /** ページの取り方を差し替える。未指定なら公開共有 API から取る。 */
  loadPages?: (book: Shelf3DCard) => Promise<PageSource[]>;
  /**
   * 見本の棚として出す。共有リンク・いいね/コメント数・並べ替え・未読・
   * 既読の記録（localStorage）を出さず、渡された順に並べる。
   */
  demo?: boolean;
  /** 一定間隔で次の本へ送る。操作・読書中・画面外・reduced-motion では止まる。 */
  autoAdvanceMs?: number;
  /** WebGL が無いとき／本が無いときに出すもの（demo のみ。/shelf はカード一覧）。 */
  fallback?: React.ReactNode;
  /** 3D の舞台の大きさを差し替える（/shelf は画面の 62〜70vh）。 */
  stageClassName?: string;
  /** 3D のレンダラーができたら呼ぶ。 */
  onReady?: () => void;
  /** WebGL コンテキスト喪失時の通知。 */
  onContextLost?: () => void;
}

const DEFAULT_STAGE_CLASS = "h-[62vh] min-h-[420px] sm:h-[70vh]";

/** WebGL が本当に使えるか、実際にコンテキストを取って確かめる。 */
function detectWebgl(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ??
      canvas.getContext("webgl") ??
      canvas.getContext("experimental-webgl");
    if (!gl) {
      return false;
    }
    // 取得できたコンテキストはすぐ手放す。放置すると同時コンテキスト数の
    // 上限に当たって、本番の Canvas が作れなくなることがある。
    const lose = (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context");
    lose?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) {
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

export default function Shelf3DExperience({
  shelfName,
  books,
  joinHref,
  shareUuid,
  inProgressAuthors,
  isOwner,
  shelfId,
  loadPages,
  demo = false,
  autoAdvanceMs,
  fallback,
  stageClassName = DEFAULT_STAGE_CLASS,
  onReady,
  onContextLost,
}: Props) {
  const t = useTranslations("shelfView");
  const tCommon = useTranslations("common");

  const [webgl, setWebgl] = useState<boolean | null>(null);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const compact = useMediaQuery("(max-width: 767px)");

  const [sortKey, setSortKey] = useState<ShelfSortKey>("newest");
  const [activeIndex, setActiveIndex] = useState(0);
  const [readBookIds, setReadBookIds] = useState<string[] | null>(null);
  const [removedBookIds, setRemovedBookIds] = useState<Set<string>>(new Set());
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  const [reading, setReading] = useState(false);
  // 読んでいる本は「棚の何番目か」ではなく本そのものを持つ。
  // インデックス経由だと、棚のスクロール位置が何かの拍子に戻ったときに
  // 表示だけ別の絵本にすり替わってしまう。
  const [readingBook, setReadingBook] = useState<Shelf3DCard | null>(null);
  const [pages, setPages] = useState<PageSource[]>([]);
  // 狭い画面の DOM リーダーに渡す、同じ本のページ（3D 用の pages と対）。
  const [readerPages, setReaderPages] = useState<PageData[]>([]);
  const [spread, setSpread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shelfControls = useRef<ShelfControls | null>(null);
  const readerControls = useRef<ReaderControls | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef({ active: false, lastX: 0, pointerId: -1 });

  const [onScreen, setOnScreen] = useState(true);

  // 利用者が棚に触れたら自動送りは再開しない（見ている本が勝手に
  // 変わると、読もうとした瞬間に別の本になる）。
  const [interacted, setInteracted] = useState(false);
  const markInteracted = useCallback(() => setInteracted(true), []);
  const handleContextLost = useCallback(() => {
    setWebgl(false);
    onContextLost?.();
  }, [onContextLost]);

  useEffect(() => {
    setWebgl(detectWebgl());
    // 見本の棚は既読を記録しない（本物の棚の未読表示を汚さない）。
    if (!demo) {
      setReadBookIds(getReadBookIds());
    }
  }, [demo]);

  // 画面外に出たらレンダリングを止める。棚はページの途中に置かれるので、
  // 下の文章を読んでいる間ずっと 60fps で GPU を回す理由がない。
  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setOnScreen(entry.isIntersecting),
      { rootMargin: "120px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [webgl]);

  const visibleBooks = useMemo(() => {
    const remaining = books.filter((book) => !removedBookIds.has(book.id));
    // 見本の棚は渡された順（見せたい順）に並べる。
    return demo ? remaining : sortShelfBooks(remaining, sortKey);
  }, [books, demo, removedBookIds, sortKey]);

  const readSet = useMemo(() => new Set(readBookIds ?? []), [readBookIds]);
  const unreadCount =
    readBookIds === null
      ? 0
      : visibleBooks.filter((book) => !readSet.has(book.id)).length;

  const clampedIndex = Math.min(activeIndex, Math.max(0, visibleBooks.length - 1));
  const activeBook = visibleBooks[clampedIndex] ?? null;
  const hudSource = reading ? readingBook : activeBook;
  const hudBook = hudSource
    ? {
        id: hudSource.id,
        title: hudSource.title,
        authorName: hudSource.authorName,
        likeCount: hudSource.likeCount,
        commentCount: hudSource.commentCount,
        status: hudSource.status,
        publicShareUuid: hudSource.publicShareUuid,
        unread: readBookIds !== null && !readSet.has(hudSource.id),
      }
    : null;

  const canvasBooks = useMemo(
    () =>
      visibleBooks.map((book) => ({
        id: book.id,
        title: book.title,
        authorName: book.authorName,
        coverImagePath: book.coverImagePath,
      })),
    [visibleBooks]
  );

  const bodyFont = useMemo(() => {
    if (typeof window === "undefined") {
      return '"Hiragino Kaku Gothic ProN", sans-serif';
    }
    const value = window
      .getComputedStyle(document.documentElement)
      .getPropertyValue("--app-font-body")
      .trim();
    return value.length > 0 ? value : '"Hiragino Kaku Gothic ProN", sans-serif';
  }, []);

  const closeReader = useCallback(() => {
    setReading(false);
    setError(null);
    setSpread(0);
  }, []);

  // 読み終えて棚に戻ったら、少し待ってからページのテクスチャを解放する。
  // すぐ捨てると戻りのアニメーションの途中で見開きが白くなる。
  useEffect(() => {
    if (reading || pages.length === 0) {
      return;
    }
    const timer = setTimeout(() => {
      setPages([]);
      setReaderPages([]);
      setReadingBook(null);
    }, 900);
    return () => clearTimeout(timer);
  }, [reading, pages.length]);

  // モードが変わったら操作の起点をキャンバスへ戻す。読み始めた直後に
  // フォーカスがどこにも無いと、キーボードだけの利用者はページを
  // めくることも棚に戻ることもできない。
  //
  // ただし「reading が実際に切り替わったとき」だけ。webgl の判定が
  // null → true になるだけでも発火させると、ページを開いた瞬間に
  // 何もしていないのに棚がフォーカスを奪い、以後 Space がページ
  // スクロールではなく「絵本を開く」に化ける。
  const previousReadingRef = useRef(reading);
  useEffect(() => {
    const switched = previousReadingRef.current !== reading;
    previousReadingRef.current = reading;
    if (!switched || webgl !== true) {
      return;
    }
    if (compact && !demo) {
      // 狭い画面では 3D の舞台を出していない。開いたときは DOM のリーダーが
      // 自分でフォーカスを取り、閉じたときは「よむ」ボタンへ戻す。
      if (!reading) {
        const readButton = rootRef.current?.querySelector<HTMLElement>(
          '[data-testid="shelf3d-read"]'
        );
        readButton?.scrollIntoView?.({ block: "center" });
        readButton?.focus({ preventScroll: true });
      }
      return;
    }
    containerRef.current?.focus({ preventScroll: true });
  }, [compact, demo, reading, webgl]);

  /**
   * 選択中の本は React 側を正とする。3Dのレンダーループから
   * 一方的に教わる作りにすると、WebGL コンテキストが失われたり
   * ループが止まったりしたときに HUD ごと固まって何も操作できなくなる。
   */
  const goToIndex = useCallback(
    (next: number) => {
      const last = Math.max(0, visibleBooks.length - 1);
      const clamped = Math.min(last, Math.max(0, next));
      setActiveIndex(clamped);
      // 別の絵本へ移ったら前のエラーは畳む。残しておくと、開けなかった
      // 絵本の文言が無関係な本の下に出たまま「もう一度」だけが効く。
      setError(null);
      shelfControls.current?.browseTo(clamped);
    },
    [visibleBooks.length]
  );

  const openBook = useCallback(
    async (index: number) => {
      const book = visibleBooks[index];
      if (!book) {
        return;
      }
      if (!loadPages && !book.publicShareUuid) {
        setError(t("card.sharePreparing"));
        return;
      }

      setLoading(true);
      setError(null);
      try {
        let coverImagePath = book.coverImagePath;
        let nextPages: PageSource[];
        let nextReaderPages: PageData[] = [];
        if (loadPages) {
          nextPages = await loadPages(book);
        } else {
          const response = await fetch(`/api/share/${book.publicShareUuid}`);
          const json = (await readApiResponse(response)) as ApiResponse<ShareData>;
          if (!json.success) {
            // An HTML error page carries no message: never fail silently.
            setError(json.error ?? t("card.loadFailed"));
            return;
          }
          coverImagePath = json.data.book.coverImagePath ?? null;
          nextPages = json.data.book.pages.map((page) => ({
            index: page.pageIndex,
            text: page.text,
            imagePath: page.imagePath,
          }));
          nextReaderPages = json.data.book.pages.map((page) => ({
            id: page.id,
            pageIndex: page.pageIndex,
            text: page.text,
            imagePath: page.imagePath,
            imageStatus: page.imageStatus,
          }));
        }
        setPages(nextPages);
        setReaderPages(nextReaderPages);
        setReadingBook({ ...book, coverImagePath });
        setSpread(0);
        setReading(true);
        if (!demo) {
          markBookAsRead(book.id);
          setReadBookIds(getReadBookIds());
        }
      } catch {
        setError(tCommon("errors.network"));
      } finally {
        setLoading(false);
      }
    },
    [demo, loadPages, t, tCommon, visibleBooks]
  );

  // 本の一覧そのものが替わったら（LP のクラスの切り替えなど）、開いている本を
  // 閉じて先頭から見せ直す。/shelf は一覧が固定なので、ここは動かない。
  const bookIdsKey = useMemo(() => books.map((book) => book.id).join("|"), [books]);
  const previousBookIdsKey = useRef(bookIdsKey);
  useEffect(() => {
    if (previousBookIdsKey.current === bookIdsKey) {
      return;
    }
    previousBookIdsKey.current = bookIdsKey;
    closeReader();
    setActiveIndex(0);
    shelfControls.current?.browseTo(0);
  }, [bookIdsKey, closeReader]);

  // 自動送り（LP のデモ用）。本の移動は goToIndex → browseTo を通すので、
  // 「並進と回転を同時にしない」動きの決まりはそのまま守られる。
  useEffect(() => {
    if (
      !autoAdvanceMs ||
      webgl !== true ||
      interacted ||
      reading ||
      reducedMotion ||
      !onScreen ||
      visibleBooks.length < 2
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      goToIndex((clampedIndex + 1) % visibleBooks.length);
    }, autoAdvanceMs);
    return () => window.clearTimeout(timer);
  }, [
    autoAdvanceMs,
    clampedIndex,
    goToIndex,
    interacted,
    onScreen,
    reading,
    reducedMotion,
    visibleBooks.length,
    webgl,
  ]);

  const removeBook = useCallback(async () => {
    if (!shelfId || !activeBook) {
      return;
    }
    setRemoving(true);
    setRemoveError(null);
    const bookId = activeBook.id;
    try {
      const response = await fetch(`/api/shelves/${shelfId}/books/${bookId}`, {
        method: "DELETE",
      });
      const json = await readApiResponse(response);
      if (!json.success) {
        setRemoveError(json.error || t("remove.failed"));
        return;
      }
      setRemovedBookIds((previous) => new Set(previous).add(bookId));
    } catch {
      setRemoveError(tCommon("errors.network"));
    } finally {
      setRemoving(false);
    }
  }, [activeBook, shelfId, t, tCommon]);

  // --- 入力。canvas ではなくラッパーの div で受ける ---------------------
  useEffect(() => {
    const node = containerRef.current;
    if (!node || webgl !== true) {
      return;
    }

    // 横方向のホイール／トラックパッド操作だけを棚送りに使う。
    // 縦ホイールまで奪うと、棚の上にカーソルがある間ページを
    // スクロールできなくなり、下のセクションへ進めなくなる。
    // 縦しか無いマウスの人には、ドラッグ・矢印キー・前後ボタン・
    // 目盛りという別の導線を用意してある。
    const onWheel = (event: WheelEvent) => {
      if (reading || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
        return;
      }
      if (Math.abs(event.deltaX) < 1) {
        return;
      }
      // passive:false でないと preventDefault が効かない。
      event.preventDefault();
      markInteracted();
      shelfControls.current?.wheelBy(event.deltaX);
    };

    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [markInteracted, reading, webgl]);

  // ドラッグは canvas の上で始まったときだけ拾う。HUD のボタンの上で
  // 始めてしまうと、setPointerCapture を使っていなくても「棚を回した」
  // 判定になって押し心地が壊れる。
  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (reading || !(event.target instanceof HTMLCanvasElement)) {
        return;
      }
      dragRef.current = { active: true, lastX: event.clientX, pointerId: event.pointerId };
      shelfControls.current?.beginDrag();
    },
    [reading]
  );

  // ポインタキャプチャは使わない。コンテナで捕まえてしまうと click の
  // 発火先がコンテナに変わり、HUD のボタンが一切押せなくなる。
  // 代わりに window で受けて、要素の外で指を離しても掴んだままにならない
  // ようにする。
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag.active || drag.pointerId !== event.pointerId) {
        return;
      }
      const dx = event.clientX - drag.lastX;
      drag.lastX = event.clientX;
      shelfControls.current?.dragBy(dx, containerRef.current?.clientWidth ?? window.innerWidth);
    };
    const onUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag.active || drag.pointerId !== event.pointerId) {
        return;
      }
      drag.active = false;
      shelfControls.current?.endDrag();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      // HUD のボタンの上で押されたキーを横取りしない。ここで
      // preventDefault してしまうと、Enter / Space でボタンを押せなくなり
      // キーボードだけの利用者が並び替えも除名も一切できなくなる。
      if (event.target !== event.currentTarget) {
        return;
      }
      if (reading) {
        switch (event.key) {
          case "ArrowRight":
            event.preventDefault();
            readerControls.current?.next();
            return;
          case "ArrowLeft":
            event.preventDefault();
            readerControls.current?.previous();
            return;
          case "Escape":
            event.preventDefault();
            closeReader();
            return;
          default:
            return;
        }
      }

      switch (event.key) {
        case "ArrowRight":
          event.preventDefault();
          goToIndex(clampedIndex + 1);
          break;
        case "ArrowLeft":
          event.preventDefault();
          goToIndex(clampedIndex - 1);
          break;
        case "Home":
          event.preventDefault();
          goToIndex(0);
          break;
        case "End":
          event.preventDefault();
          goToIndex(visibleBooks.length - 1);
          break;
        case "Enter":
        case " ":
          event.preventDefault();
          void openBook(clampedIndex);
          break;
        default:
          break;
      }
    },
    [clampedIndex, closeReader, goToIndex, openBook, reading, visibleBooks.length]
  );

  // 自動送りが動いている間（まだ触られていない間）は、送るたびの読み上げを
  // しない（5 秒ごとに読み上げが割り込むのを防ぐ）。止めるボタンも出す。
  const autoplaying = Boolean(
    autoAdvanceMs && webgl === true && !interacted && !reducedMotion && visibleBooks.length > 1
  );

  // 見本の棚: 本物の棚のカード一覧（参加リンク・共有リンク付き）は出さない。
  if (demo && (visibleBooks.length === 0 || webgl === false)) {
    return <>{fallback ?? null}</>;
  }

  const cardList = (
    <ShelfBookGrid
      shelfName={shelfName}
      books={books}
      joinHref={joinHref}
      shareUuid={shareUuid}
      inProgressAuthors={inProgressAuthors}
      isOwner={isOwner}
      shelfId={shelfId}
    />
  );

  // 並べる本がまだ1冊も無い棚は、3Dの空っぽの板を見せても仕方がない。
  // 「まだありません」も「◯◯さんが作成中です」もカード一覧側が
  // すでに持っているので、そのまま任せる。
  if (visibleBooks.length === 0) {
    return cardList;
  }

  // WebGL が無い環境（古い端末・GPU 無効化・一部の埋め込みブラウザ）では
  // 既存のカード一覧をそのまま出す。読めなくなるより遥かにましなので、
  // ここは必ず残す。
  if (webgl === false) {
    return (
      <div className="flex flex-col gap-4">
        <p className="rounded-2xl bg-paper-deep px-4 py-3 text-sm text-ink-2" role="status">
          {t("shelf3d.unsupported")}
        </p>
        {cardList}
      </div>
    );
  }

  // 狭い画面の本物の棚では、3D の見開きの代わりに DOM のリーダーで読む
  // （理由は ShelfInlineReader のコメント）。見本の棚（LP）は 3D のまま。
  const inlineReader = compact && !demo && reading;
  const stageSizeClass = inlineReader
    ? "hidden"
    : !demo && !reading
      ? "hidden h-[38vh] min-h-[260px] md:block"
      : stageClassName;

  return (
    <div ref={rootRef} className={demo ? "flex flex-col" : "flex flex-col gap-4"}>
      {inlineReader && readingBook && (
        <ShelfInlineReader
          // 別の絵本を開いたら必ず表紙から読み直す。
          key={readingBook.id}
          title={readingBook.title}
          pages={readerPages}
          coverImagePath={readingBook.coverImagePath}
          shareHref={readingBook.publicShareUuid ? `/share/${readingBook.publicShareUuid}` : null}
          onClose={closeReader}
        />
      )}
      <div
        ref={containerRef}
        role="application"
        aria-label={t("shelf3d.canvasLabel", { shelfName })}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
        // HUD のボタンを含め、棚の上の操作はすべて「触った」とみなす。
        onPointerDownCapture={markInteracted}
        onKeyDownCapture={markInteracted}
        // touch-pan-y: 縦スワイプはページのスクロールに残し、横方向だけ
        // 棚送りに使う。touch-none にするとスマホで棚から下へ抜けられなくなる。
        className={`relative isolate ${stageSizeClass} w-full touch-pan-y select-none overflow-hidden rounded-3xl border border-line bg-paper-deep shadow-book focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
        data-testid="shelf3d-stage"
      >
        {/* 狭い画面の本物の棚は一覧と DOM のリーダーだけで足りるので、
            three.js を読み込まない。 */}
        {webgl === true && (demo || !compact) && (
          <ShelfCanvas
            books={canvasBooks}
            brandLabel={t("card.brand")}
            reducedMotion={reducedMotion}
            compact={compact}
            focused={false}
            reading={reading}
            readingBookId={readingBook?.id ?? null}
            readingPages={pages}
            spread={spread}
            bodyFont={bodyFont}
            active={onScreen || reading}
            activeIndex={clampedIndex}
            onActiveIndexChange={setActiveIndex}
            onOpen={(index) => void openBook(index)}
            onSpreadChange={setSpread}
            shelfControlsRef={shelfControls}
            readerControlsRef={readerControls}
            onReady={onReady}
            onContextLost={handleContextLost}
            demo={demo}
          />
        )}

        {/* モードの変化を読み上げに伝える。canvas 自体は無音なので、
            ここが唯一の手がかりになる。 */}
        <p
          className="sr-only"
          role="status"
          aria-live="polite"
          data-testid="shelf3d-announce"
        >
          {autoplaying
            ? ""
            : reading && readingBook
            ? t("shelf3d.readingAnnouncement", {
                title: readingBook.title,
                current: spread + 1,
                total: spreadCount(pages.length) + 1,
              })
            : activeBook
              ? t("shelf3d.selectedAnnouncement", { title: activeBook.title })
              : ""}
        </p>

        {!inlineReader && <ShelfHud
          // 読書中は「開いた本」を、棚では「選択中の本」を出す。
          book={hudBook}
          index={clampedIndex}
          total={visibleBooks.length}
          reading={reading}
          spread={spread}
          spreadTotal={spreadCount(pages.length)}
          loading={loading}
          error={error}
          canManage={Boolean(isOwner && shelfId)}
          demo={demo}
          shelfControlsOnly={!demo && !reading}
          onStopAutoplay={autoplaying ? markInteracted : undefined}
          removing={removing}
          removeError={removeError}
          sortKey={sortKey}
          unreadCount={unreadCount}
          onSortChange={setSortKey}
          onBrowseBy={(step) => goToIndex(clampedIndex + step)}
          onBrowseTo={goToIndex}
          onRead={() => void openBook(clampedIndex)}
          onClose={closeReader}
          onTurn={(direction) =>
            direction === 1
              ? readerControls.current?.next()
              : readerControls.current?.previous()
          }
          onRetry={() => void openBook(clampedIndex)}
          onRemove={() => void removeBook()}
        />}
      </div>

      {!reading && (
        <div className={demo ? "" : "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(330px,390px)]"}>
          <ShelfAccessibleList
            books={visibleBooks}
            readSet={readSet}
            selectedIndex={clampedIndex}
            sortKey={sortKey}
            onSortChange={setSortKey}
            showSort={compact}
            showUnread={readBookIds !== null}
            onSelect={(index) => {
              markInteracted();
              goToIndex(index);
            }}
            demo={demo}
          />
          {!demo && hudBook && (
            <ShelfSelectionDetails
              book={hudBook}
              index={clampedIndex}
              total={visibleBooks.length}
              unreadCount={unreadCount}
              loading={loading}
              error={error}
              canManage={Boolean(isOwner && shelfId)}
              removing={removing}
              removeError={removeError}
              onBrowseBy={(step) => goToIndex(clampedIndex + step)}
              onRead={() => void openBook(clampedIndex)}
              onRetry={() => void openBook(clampedIndex)}
              onRemove={() => void removeBook()}
            />
          )}
        </div>
      )}

      {(inProgressAuthors ?? []).length > 0 && (
        <p className="text-sm text-ink-3">
          {(inProgressAuthors ?? [])
            .map((authorName) => t("inProgress.making", { authorName }))
            .join(" / ")}
        </p>
      )}

      {!demo && <p className="text-xs text-ink-3">{t("shelfLabel", { shelfName })}</p>}
    </div>
  );
}
