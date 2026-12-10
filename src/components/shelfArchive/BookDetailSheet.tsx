"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import RemoveBookButton from "@/components/RemoveBookButton";
import type { OwnerImageChange } from "@/components/OwnerImageTools";
import { BookOpenIcon, ChatBubbleIcon, HeartIcon } from "@/components/Icons";
import ShelfInlineReader from "@/components/shelf3d/ShelfInlineReader";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import type { BookProfile } from "@/lib/bookProfile";
import { pickText, type SupportedLocale } from "@/lib/i18n";
import { clothPaletteFor } from "@/lib/shelf3d/palette";
import { isValidIllustrationStyle } from "@/lib/validation";
import type { PageData } from "@/types";
import InkPoster from "./InkPoster";
import styles from "./detailSheet.module.css";
import type { ArchiveBook } from "./types";

const OPEN_MS = 1050;
const CLOSE_MS = 850;
const SHEET_EASE = "cubic-bezier(.76,0,.18,1)";
const RISE_MS = 900;
const EXCERPT_LIMIT = 150;

export type BookReaderContent = { pages: PageData[]; profile?: BookProfile | null };

/** どの本のページか、を必ず組にして持つ（開き直したときに前の本のページを使わない）。 */
type PagesState =
  | { bookId: string | null; status: "loading" }
  | { bookId: string; status: "ready"; content: BookReaderContent }
  | { bookId: string; status: "error"; message: string };

/** シートの中のリーダーへそのまま渡すもの（持ち主のページ /book だけが使う）。 */
export interface SheetReaderOptions {
  bookId?: string;
  editable?: boolean;
  profile?: BookProfile | null;
  profileShared?: boolean;
  onProfileSaved?(profile: BookProfile | null): void;
  onTitleSaved?(title: string): void;
  onPageSaved?(pageId: string, text: string): void;
  coverUploaded?: boolean;
  onPageImageChanged?(pageId: string, change: OwnerImageChange): void;
  onCoverImageChanged?(change: OwnerImageChange): void;
}

interface Props {
  /** 開いている本。null なら閉じている。 */
  book: ArchiveBook | null;
  /** 本棚での巻数（"01"）。本棚に並んでいない本は null（名前だけ出す）。 */
  volumeLabel: string | null;
  /** 左上の帯に出す名前。棚の名前、棚に無い本ではサービス名。 */
  brandName: string;
  reducedMotion: boolean;
  unread?: boolean;
  /** いいね・かんそうの数を出すか（棚では出す）。 */
  showReactions?: boolean;
  /**
   * ページを公開リンク越しに読むか（棚では読む）。読む場合、リンクの無い本には
   * 冒頭の代わりに「公開リンクを準備中」と出す。持ち主のページはページを手元に
   * 持っているので false（非公開の本に「準備中」と嘘をつかない）。
   */
  pagesViaShareLink?: boolean;
  /** 幹事が棚から外せるか。onRemove と組で使う。 */
  canManage?: boolean;
  removing?: boolean;
  removeError?: string | null;
  /** 見本の本棚（LP）として開く。仮の作成日を出さず、見出し id を一意にする。 */
  demo?: boolean;
  /** 紙が広がり始める（閉じるときは戻っていく）表紙の矩形。 */
  getOriginRect(): DOMRect | null;
  loadContent(book: ArchiveBook): Promise<BookReaderContent>;
  onRead?(book: ArchiveBook): void;
  onRemove?(book: ArchiveBook): void;
  /** 閉じるアニメーションが終わったとき。 */
  onClosed(): void;
  readerOptions?: SheetReaderOptions;
  /**
   * 詳細を飛ばして、ページが届きしだいリーダーを開く（持ち主の「タイトル・本文を
   * 編集する」から）。閉じるまで続く。
   */
  openInReader?: boolean;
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

/** シートの中のリーダーで、持ち主が題名か本文を編集している途中か（BookViewer の data-editing）。 */
function isEditingInside(dialog: HTMLDialogElement): boolean {
  return dialog.querySelector(".book-viewer[data-editing='true']") !== null;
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
  volumeLabel,
  brandName,
  reducedMotion,
  unread = false,
  showReactions = true,
  pagesViaShareLink = true,
  canManage = false,
  removing = false,
  removeError = null,
  demo = false,
  getOriginRect,
  loadContent,
  onRead,
  onRemove,
  onClosed,
  readerOptions,
  openInReader = false,
}: Props) {
  const t = useTranslations("shelfView");
  const format = useFormatter();
  const locale = useLocale() as SupportedLocale;
  const generatedTitleId = useId();
  const titleId = demo ? generatedTitleId : "shelf-archive-sheet-title";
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
  const reading =
    bookId !== null &&
    pagesForBook.status === "ready" &&
    // 「よむ」と同じく、ページの無い本はリーダーを開かない（詳細のまま）。
    (readerBookId === bookId || (openInReader && pagesForBook.content.pages.length > 0));

  const latest = useRef({ getOriginRect, onClosed, reducedMotion });
  latest.current = { getOriginRect, onClosed, reducedMotion };

  const cancelAnimations = () => {
    animations.current.forEach((animation) => {
      // Per the Web Animations spec, cancel() rejects animation.finished with AbortError.
      animation.finished?.catch((error: unknown) => {
        if ((error as { name?: unknown } | null)?.name !== "AbortError") {
          throw error;
        }
      });
      animation.cancel();
    });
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
      // 閉じたら、前に開いたときのページは捨てる。残すと同じ本を開き直したとき、
      // その古い「ready」で一度描いてから下の setPagesState で「loading」に戻る:
      // openInReader ではリーダーが付いて外れてまた付き（PR #39 の Codex レビュー）、
      // 詳細では冒頭の文が一瞬「読み込み中」に変わっていた。
      setPagesState({ bookId: null, status: "loading" });
      return;
    }
    let cancelled = false;
    const id = book.id;
    setPagesState({ bookId: id, status: "loading" });
    loadContent(book)
      .then((content) => {
        if (!cancelled) {
          setPagesState({ bookId: id, status: "ready", content });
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

  // こちらから閉じた回数。dialog の close イベントは後から（タスクで）届くので、
  // 数で「自分で閉じた分」と「ブラウザが閉じた分」を見分ける。
  const ownCloses = useRef(0);
  const closeDialog = (dialog: HTMLDialogElement) => {
    if (typeof dialog.close === "function") {
      ownCloses.current += 1;
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  };

  const finishClose = useCallback(() => {
    const dialog = dialogRef.current;
    cancelAnimations();
    // 次に開くときは、どの本でも必ず詳細から始める。
    setReaderBookId(null);
    if (dialog?.open) {
      closeDialog(dialog);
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
      // Normally unreachable while the owner edits (the keydown is stopped
      // below), but never leave the sheet half-closed: a cancel the browser
      // will not let us stop goes on to the same folding close.
      if (event.cancelable && isEditingInside(dialog)) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      requestClose();
    };
    // The browser can close a modal dialog by itself: Chrome's close watcher
    // makes a second Esc with no user activation in between uncancelable. Run
    // the same clean-up as our own close (scroll lock, parent state), or the
    // page stayed unscrollable and the sheet could not be opened again.
    const onClose = () => {
      if (ownCloses.current > 0) {
        ownCloses.current -= 1;
        return;
      }
      cancelAnimations();
      setReaderBookId(null);
      closing.current = false;
      latest.current.onClosed();
    };
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("close", onClose);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("close", onClose);
    };
  }, [requestClose]);

  // While the owner has an edit open in the reader, Esc must not turn into a
  // close request at all (focus may be on 保存, on the reader, on <body>…).
  // Cancelling the keydown stops the request before the dialog sees it; the
  // reader still gets the key and cancels the edit when focus is inside it.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !bookId) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isEditingInside(dialog)) {
        event.preventDefault();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [bookId]);

  // 本が消えた（除名した）ら、アニメーションなしで閉じる。
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!bookId) {
      setReaderBookId(null);
    }
    if (!bookId && dialog?.open) {
      cancelAnimations();
      closeDialog(dialog);
    }
  }, [bookId]);

  const startReading = () => {
    if (!book || pagesForBook.status !== "ready") {
      return;
    }
    onRead?.(book);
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
  const content = pagesForBook.status === "ready" ? pagesForBook.content : null;
  const pages = content?.pages ?? [];
  const excerpt = excerptOf(pages);
  const shareMissing = pagesViaShareLink && Boolean(book && !book.publicShareUuid);

  return (
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      data-shelf-archive-sheet=""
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
            <span className={styles.brandName}>{brandName}</span>
            <span className={styles.brandLine} />
            <span className={styles.brandSub}>{t("card.brand")}</span>
          </p>

          {reading ? (
            <div className={styles.reader}>
              <ShelfInlineReader
                key={book.id}
                variant="sheet"
                title={book.title}
                pages={pages}
                profile={readerOptions?.profile ?? content?.profile}
                profileShared={readerOptions?.profileShared}
                onProfileSaved={readerOptions?.onProfileSaved}
                shareHref={book.publicShareUuid ? `/share/${book.publicShareUuid}` : null}
                onClose={requestClose}
                coverImagePath={book.coverImagePath}
                authorName={book.authorName}
                volumeLabel={volumeLabel}
                cloth={palette}
                bookId={readerOptions?.bookId}
                editable={readerOptions?.editable}
                onTitleSaved={readerOptions?.onTitleSaved}
                onPageSaved={readerOptions?.onPageSaved}
                coverUploaded={readerOptions?.coverUploaded}
                onPageImageChanged={readerOptions?.onPageImageChanged}
                onCoverImageChanged={readerOptions?.onCoverImageChanged}
              />
            </div>
          ) : (
            <div className={styles.sheetGrid}>
              <div className={styles.sheetText}>
                <div className={styles.line}>
                  <span className={`${styles.lineInner} ${styles.lbl} ${styles.sheetSub}`} data-rise>
                    <span>
                      {volumeLabel ? `No.${volumeLabel} / ${author}` : author}
                    </span>
                    {unread && <span className={styles.unread}>{t("card.unread")}</span>}
                  </span>
                </div>
                <div className={styles.line}>
                  <h2 id={titleId} className={`${styles.lineInner} ${styles.sheetTitle}`} data-rise>
                    {book.title}
                  </h2>
                </div>
                <div className={styles.line}>
                  <span className={`${styles.lineInner} ${styles.sheetMeta}`} data-rise>
                    {!demo && book.groupName && <span>{book.groupName}</span>}
                    {!demo && <span>{format.dateTime(new Date(book.createdAt), { dateStyle: "medium" })}</span>}
                    {demo && book.subtitle && <span>{book.subtitle}</span>}
                    {styleLabel && <span>{styleLabel}</span>}
                    {pages.length > 0 && <span>{t("archive.pages", { count: pages.length })}</span>}
                    {book.status === "partial" && <span>{t("card.partial")}</span>}
                    {showReactions && (
                      <>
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
                      </>
                    )}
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
                      // A plain full-page link on purpose: the share page reads the
                      // shelf URL from document.referrer to offer "← 本棚へもどる"
                      // (shelfReferrer.ts). rel="noreferrer" or next/link would drop it.
                      <a className={`${styles.lbl} ${styles.sheetLink}`} href={`/share/${book.publicShareUuid}`}>
                        <ChatBubbleIcon className="h-4 w-4" size={16} />
                        {t("shelf3d.openSharePage")}
                      </a>
                    )}
                    {canManage && onRemove && (
                      <RemoveBookButton
                        key={book.id}
                        bookId={book.id}
                        title={book.title}
                        authorName={book.authorName}
                        disabled={removing}
                        variant="pill"
                        onConfirm={() => onRemove?.(book)}
                      />
                    )}
                  </div>
                </div>
                {readerOptions?.editable && (
                  <p className={styles.sheetEditHint} data-testid="shelf-archive-edit-hint">
                    {t("archive.ownerEditHint")}
                  </p>
                )}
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
