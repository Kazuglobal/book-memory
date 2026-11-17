"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import RemoveBookButton from "@/components/RemoveBookButton";
import { BookOpenIcon, ChatBubbleIcon, HeartIcon } from "@/components/Icons";
import ShelfInlineReader from "@/components/shelf3d/ShelfInlineReader";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import { pickText, type SupportedLocale } from "@/lib/i18n";
import { clothPaletteFor } from "@/lib/shelf3d/palette";
import { isValidIllustrationStyle } from "@/lib/validation";
import type { PageData } from "@/types";
import InkPoster from "./InkPoster";
import styles from "./detailSheet.module.css";
import { volumeNumber, type ArchiveBook } from "./types";

const OPEN_MS = 1050;
const CLOSE_MS = 850;
const SHEET_EASE = "cubic-bezier(.76,0,.18,1)";
const RISE_MS = 900;
const EXCERPT_LIMIT = 150;

/** どの本のページか、を必ず組にして持つ（開き直したときに前の本のページを使わない）。 */
type PagesState =
  | { bookId: string | null; status: "loading" }
  | { bookId: string; status: "ready"; pages: PageData[] }
  | { bookId: string; status: "error"; message: string };

interface Props {
  /** 開いている本。null なら閉じている。 */
  book: ArchiveBook | null;
  index: number;
  shelfName: string;
  reducedMotion: boolean;
  unread: boolean;
  canManage: boolean;
  removing: boolean;
  removeError: string | null;
  /** 紙が広がり始める（閉じるときは戻っていく）表紙の矩形。 */
  getOriginRect(): DOMRect | null;
  loadPages(book: ArchiveBook): Promise<PageData[]>;
  onRead(book: ArchiveBook): void;
  onRemove(book: ArchiveBook): void;
  /** 閉じるアニメーションが終わったとき。 */
  onClosed(): void;
}

function insetFrom(rect: DOMRect | null): string {
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return `inset(${height / 2}px ${width / 2}px ${height / 2}px ${width / 2}px round 3px)`;
  }
  const top = Math.max(0, rect.top);
  const left = Math.max(0, rect.left);
  const right = Math.max(0, width - rect.right);
  const bottom = Math.max(0, height - rect.bottom);
  return `inset(${top}px ${right}px ${bottom}px ${left}px round 3px)`;
}

function excerptOf(pages: readonly PageData[]): string {
  const first = [...pages]
    .sort((a, b) => a.pageIndex - b.pageIndex)
    .find((page) => page.text.trim().length > 0);
  if (!first) {
    return "";
  }
  const text = first.text.trim();
  return text.length > EXCERPT_LIMIT ? `${text.slice(0, EXCERPT_LIMIT)}…` : text;
}

/**
 * 表紙を押すと開く詳細。表紙の矩形から1枚の紙が広がって画面を覆い、
 * 文字が下からせり上がり、表紙の絵がインクのようににじみ出る。
 * 「よむ」でそのまま同じ紙の上で絵本を読む（ページを離れない）。
 */
export default function BookDetailSheet({
  book,
  index,
  shelfName,
  reducedMotion,
  unread,
  canManage,
  removing,
  removeError,
  getOriginRect,
  loadPages,
  onRead,
  onRemove,
  onClosed,
}: Props) {
  const t = useTranslations("shelfView");
  const format = useFormatter();
  const locale = useLocale() as SupportedLocale;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const animations = useRef<Animation[]>([]);
  const closing = useRef(false);
  // 「いま読んでいる本」。モードを真偽で持つと、閉じて別の本を開き直した最初の
  // レンダーで前の本のリーダーが一瞬マウントされ、フォーカスを奪っていた。
  const [readerBookId, setReaderBookId] = useState<string | null>(null);
  const [pagesState, setPagesState] = useState<PagesState>({ bookId: null, status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const bookId = book?.id ?? null;
  const pagesForBook: PagesState =
    pagesState.bookId === bookId ? pagesState : { bookId, status: "loading" };
  const reading = bookId !== null && readerBookId === bookId && pagesForBook.status === "ready";

  const latest = useRef({ getOriginRect, onClosed, reducedMotion });
  latest.current = { getOriginRect, onClosed, reducedMotion };

  const cancelAnimations = () => {
    animations.current.forEach((animation) => animation.cancel());
    animations.current = [];
  };

  // 開く: 表紙の矩形から紙を広げる。
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !bookId) {
      return;
    }
    closing.current = false;
    // 紙が広がり始める矩形は、スクロールを止める前（＝利用者が見ていた位置）で測る。
    const origin = insetFrom(latest.current.getOriginRect());
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    }
    dialog.scrollTop = 0;
    closeRef.current?.focus({ preventScroll: true });

    // 後ろのページのスクロールを止める。html ではなく body に付ける: html を
    // visible 以外にすると body の overflow がビューポートへ移らなくなり、body が
    // スクロール容器になって sticky ヘッダーの基準がずれる。消える縦スクロールバーの
    // 幅は body の右の余白で埋め、背景が横へずれないようにする（scrollbar-gutter は
    // overflow が body から移ったビューポートでは効かなかった）。
    const html = document.documentElement;
    const body = document.body;
    const scrollbar = Math.max(0, window.innerWidth - html.clientWidth);
    const previousOverflow = body.style.overflow;
    const previousPadding = body.style.paddingRight;
    html.dataset.scrollLocked = "true";
    body.style.overflow = "hidden";
    if (scrollbar > 0) {
      body.style.paddingRight = `${scrollbar}px`;
    }

    const reduced = latest.current.reducedMotion;
    if (typeof dialog.animate === "function") {
      cancelAnimations();
      animations.current.push(
        dialog.animate(
          [{ clipPath: origin }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }],
          { duration: reduced ? 1 : OPEN_MS, easing: SHEET_EASE, fill: "both" }
        )
      );
      dialog.querySelectorAll<HTMLElement>("[data-rise]").forEach((line, order) => {
        animations.current.push(
          line.animate([{ transform: "translateY(110%)" }, { transform: "translateY(0)" }], {
            duration: reduced ? 1 : RISE_MS,
            delay: reduced ? 0 : 620 + order * 75,
            easing: "cubic-bezier(.2,.8,.2,1)",
            fill: "both",
          })
        );
      });
    }

    return () => {
      body.style.overflow = previousOverflow;
      body.style.paddingRight = previousPadding;
      delete html.dataset.scrollLocked;
    };
  }, [bookId]);

  // 冒頭のページ（と、よむときのページ）を取る。
  useEffect(() => {
    if (!book) {
      return;
    }
    let cancelled = false;
    const id = book.id;
    setPagesState({ bookId: id, status: "loading" });
    loadPages(book)
      .then((pages) => {
        if (!cancelled) {
          setPagesState({ bookId: id, status: "ready", pages });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setPagesState({
            bookId: id,
            status: "error",
            message: error instanceof Error && error.message ? error.message : t("card.loadFailed"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
    // book の中身ではなく「どの本か」と再試行の回数で取り直す。
  }, [bookId, attempt]);

  const finishClose = useCallback(() => {
    const dialog = dialogRef.current;
    cancelAnimations();
    // 次に開くときは、どの本でも必ず詳細から始める。
    setReaderBookId(null);
    if (dialog?.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
    closing.current = false;
    latest.current.onClosed();
  }, []);

  // 閉じる: 紙を今の表紙の位置へ畳んで戻す。
  const requestClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || closing.current) {
      return;
    }
    closing.current = true;
    if (typeof dialog.animate !== "function") {
      finishClose();
      return;
    }
    cancelAnimations();
    const animation = dialog.animate(
      [{ clipPath: "inset(0px 0px 0px 0px round 0px)" }, { clipPath: insetFrom(latest.current.getOriginRect()) }],
      { duration: latest.current.reducedMotion ? 1 : CLOSE_MS, easing: SHEET_EASE, fill: "both" }
    );
    animations.current.push(animation);
    animation.onfinish = finishClose;
  }, [finishClose]);

  // Esc（dialog の cancel）でも同じ閉じ方をする。
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    const onCancel = (event: Event) => {
      event.preventDefault();
      requestClose();
    };
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, [requestClose]);

  // 本が消えた（除名した）ら、アニメーションなしで閉じる。
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!bookId) {
      setReaderBookId(null);
    }
    if (!bookId && dialog?.open) {
      cancelAnimations();
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [bookId]);

  const startReading = () => {
    if (!book || pagesForBook.status !== "ready") {
      return;
    }
    onRead(book);
    setReaderBookId(book.id);
    if (dialogRef.current) {
      dialogRef.current.scrollTop = 0;
    }
  };

  const palette = book ? clothPaletteFor(book.id) : null;
  const author = book?.authorName || t("card.anonymous");
  const styleLabel =
    book && isValidIllustrationStyle(book.illustrationStyle)
      ? pickText(ILLUSTRATION_STYLES[book.illustrationStyle].label, locale)
      : null;
  const pages = pagesForBook.status === "ready" ? pagesForBook.pages : [];
  const excerpt = excerptOf(pages);
  const shareMissing = Boolean(book && !book.publicShareUuid);

  return (
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      // 見出し（h2）はリーダーを開くと描かれないので、名前は題名で直接付ける。
      aria-label={book?.title}
      data-testid="shelf-archive-sheet"
    >
      {book && palette && (
        <>
          <button
            ref={closeRef}
            type="button"
            className={`${styles.lbl} ${styles.box} ${styles.sheetClose}`}
            onClick={requestClose}
            data-testid="shelf-archive-sheet-close"
          >
            {t("archive.closeLabel")}
          </button>
          <p className={`${styles.lbl} ${styles.sheetBrand}`} aria-hidden="true">
            <span className={styles.brandName}>{shelfName}</span>
            <span className={styles.brandLine} />
            <span className={styles.brandSub}>{t("card.brand")}</span>
          </p>

          {reading ? (
            <div className={styles.reader}>
              <ShelfInlineReader
                key={book.id}
                title={book.title}
                pages={pages}
                shareHref={book.publicShareUuid ? `/share/${book.publicShareUuid}` : null}
                onClose={requestClose}
              />
            </div>
          ) : (
            <div className={styles.sheetGrid}>
              <div className={styles.sheetText}>
                <div className={styles.line}>
                  <span className={`${styles.lineInner} ${styles.lbl} ${styles.sheetSub}`} data-rise>
                    <span>
                      No.{volumeNumber(index)} / {author}
                    </span>
                    {unread && <span className={styles.unread}>{t("card.unread")}</span>}
                  </span>
                </div>
                <div className={styles.line}>
                  <h2 id="shelf-archive-sheet-title" className={`${styles.lineInner} ${styles.sheetTitle}`} data-rise>
                    {book.title}
                  </h2>
                </div>
                <div className={styles.line}>
                  <span className={`${styles.lineInner} ${styles.sheetMeta}`} data-rise>
                    <span>{format.dateTime(new Date(book.createdAt), { dateStyle: "medium" })}</span>
                    {styleLabel && <span>{styleLabel}</span>}
                    {pages.length > 0 && <span>{t("archive.pages", { count: pages.length })}</span>}
                    {book.status === "partial" && <span>{t("card.partial")}</span>}
                    <span className={styles.sheetMetaItem}>
                      <HeartIcon className="h-3.5 w-3.5" size={14} />
                      <span className="sr-only">{t("archive.likes")}</span>
                      {book.likeCount}
                    </span>
                    <span className={styles.sheetMetaItem}>
                      <ChatBubbleIcon className="h-3.5 w-3.5" size={14} />
                      <span className="sr-only">{t("archive.comments")}</span>
                      {book.commentCount}
                    </span>
                  </span>
                </div>
                <div className={styles.line}>
                  <p
                    className={`${styles.lineInner} ${styles.sheetExcerpt} ${excerpt ? "" : styles.sheetExcerptMuted}`}
                    data-rise
                    data-testid="shelf-archive-excerpt"
                  >
                    {shareMissing
                      ? t("card.sharePreparing")
                      : pagesForBook.status === "loading"
                        ? t("archive.excerptLoading")
                        : excerpt || " "}
                  </p>
                </div>
                <div className={styles.line}>
                  <p className={`${styles.lineInner} ${styles.sheetCredit}`} data-rise>
                    {book.authorName
                      ? t("archive.credit", { authorName: book.authorName })
                      : t("archive.creditAnonymous")}
                  </p>
                </div>
                <div className={styles.line}>
                  <div className={`${styles.lineInner} ${styles.sheetActions}`} data-rise>
                    <button
                      type="button"
                      className={`${styles.lbl} ${styles.readButton}`}
                      onClick={startReading}
                      disabled={pagesForBook.status !== "ready" || pages.length === 0}
                      data-testid="shelf-archive-read"
                    >
                      <BookOpenIcon className="h-4 w-4" size={16} />
                      {pagesForBook.status === "loading" && !shareMissing ? t("shelf3d.opening") : t("shelf3d.read")}
                    </button>
                    {book.publicShareUuid && (
                      <a className={`${styles.lbl} ${styles.sheetLink}`} href={`/share/${book.publicShareUuid}`}>
                        <ChatBubbleIcon className="h-4 w-4" size={16} />
                        {t("shelf3d.openSharePage")}
                      </a>
                    )}
                    {canManage && (
                      <RemoveBookButton
                        key={book.id}
                        bookId={book.id}
                        title={book.title}
                        authorName={book.authorName}
                        disabled={removing}
                        variant="pill"
                        onConfirm={() => onRemove(book)}
                      />
                    )}
                  </div>
                </div>
                {pagesForBook.status === "error" && !shareMissing && (
                  <p className={styles.sheetError} role="alert">
                    {pagesForBook.message}
                    <button type="button" className={styles.sheetErrorRetry} onClick={() => setAttempt((n) => n + 1)}>
                      {t("shelf3d.retry")}
                    </button>
                  </p>
                )}
                {removeError && (
                  <p className={styles.sheetError} role="alert">
                    {removeError}
                  </p>
                )}
              </div>
              <div className={styles.posterWrap}>
                <InkPoster
                  imagePath={book.coverImagePath}
                  title={book.title}
                  label={t("card.coverAlt", { title: book.title })}
                  cloth={palette.cloth}
                  foil={palette.foil}
                  playKey={book.id}
                  reducedMotion={reducedMotion}
                />
              </div>
            </div>
          )}
        </>
      )}
    </dialog>
  );
}
