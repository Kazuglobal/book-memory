"use client";

import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BookProfileEditor, BookProfilePage } from "./BookProfilePage";
import CoverFace from "./CoverFace";
import OwnerImageTools, { type OwnerImageChange, type OwnerImageTarget } from "./OwnerImageTools";
import MobileBookPage from "./MobileBookPage";
import PageTurnOverlay from "./PageTurnOverlay";
import SpreadSheet from "./SpreadSheet";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  XMarkIcon,
} from "@/components/Icons";
import type { PageData } from "@/types";
import {
  getSpreadSheets,
  getViewerPageLabel,
  getViewerPageStep,
  getViewerSpread,
  getViewerTurnSpec,
  PROFILE_PAGE,
  type ViewerSheetPair,
  type ViewerTurnSpec,
} from "@/lib/bookLayout";
import { getTurnMotionConfig, useTurnMotion } from "@/lib/useTurnMotion";
import { MAX_PAGE_TEXT_LENGTH } from "@/lib/validation";
import {
  READER_FONT_SIZES,
  READER_FONT_SIZE_TEXT_CLASSNAMES,
  getStoredReaderFontSize,
  storeReaderFontSize,
  type ReaderFontSize,
} from "@/lib/readerFontSize";
import { readApiResponse } from "@/lib/clientApi";
import type { BookProfile } from "@/lib/bookProfile";

interface Props {
  title: string;
  pages: PageData[];
  profile?: BookProfile | null;
  profileShared?: boolean;
  onProfileSaved?(profile: BookProfile | null): void;
  showShareButton?: boolean;
  bookId?: string;
  editable?: boolean;
  /** 専用の表紙の絵。無ければ1ページ目の絵を表紙に使う。 */
  coverImagePath?: string | null;
  /** 表紙の題箋に出す名前。 */
  authorName?: string | null;
  /** 本棚での巻数（"01"）。本棚に並んでいる本だけ。 */
  volumeLabel?: string | null;
  /** 布の色（表紙の絵が無い本で見える）。本棚と同じ色にするため、本の id から決めた色を渡す。 */
  cloth?: { cloth: string; foil: string } | null;
  /** 題名を保存できたとき（表紙の外に題名を出している画面が追いつくため）。 */
  onTitleSaved?: (title: string) => void;
  /** 本文を保存できたとき（リーダーを開き直したときに古い本文へ戻らないように）。 */
  onPageSaved?: (pageId: string, text: string) => void;
  /** 表紙に、持ち主がアップロードした写真が出ているか。 */
  coverUploaded?: boolean;
  /** 持ち主がページの絵を替えた・AI の絵にもどしたとき。 */
  onPageImageChanged?: (pageId: string, change: OwnerImageChange) => void;
  /** 持ち主が表紙を替えた・AI の絵にもどしたとき。 */
  onCoverImageChanged?: (change: OwnerImageChange) => void;
}

/** めくり始めたときに読んでいた本文の位置。めくった紙の表と、戻ったときに使う。 */
interface ScrollMemory {
  pageId: string;
  top: number;
}

/** 指が縦か横かを決めるまでに動いてよい距離（px）。 */
const SWIPE_SLOP = 10;
/** 横の動きが縦のこの倍を超えたら、ページめくりとして扱う。 */
const SWIPE_HORIZONTAL_RATIO = 1.2;

function LineArrow({ direction }: { direction: -1 | 1 }) {
  return (
    <svg viewBox="0 0 24 12" fill="none" stroke="currentColor" strokeWidth={1.4} aria-hidden="true">
      <path d={direction === -1 ? "M6 1L1 6l5 5M1 6h23" : "M18 1l5 5-5 5M23 6H0"} />
    </svg>
  );
}

export default function BookViewer({
  title,
  pages,
  profile = null,
  profileShared = false,
  onProfileSaved,
  showShareButton = true,
  bookId,
  editable = false,
  coverImagePath,
  authorName = null,
  volumeLabel = null,
  cloth = null,
  onTitleSaved,
  onPageSaved,
  coverUploaded = false,
  onPageImageChanged,
  onCoverImageChanged,
}: Props) {
  const t = useTranslations("book.viewer");
  const tProfile = useTranslations("book.profile");
  const tCommon = useTranslations("common");
  const [displayPage, setDisplayPage] = useState(-1); // -1 = cover
  const [isMobile, setIsMobile] = useState(false);
  const [fontSize, setFontSize] = useState<ReaderFontSize>("medium");

  const handleTurnCommit = useCallback((spec: ViewerTurnSpec) => {
    setDisplayPage(spec.commitPage);
  }, []);

  // On a phone the reader is one screen tall, but the page around it can
  // still scroll (the share page has the other books below it). Turning a
  // page from there brings the whole reader back into view, so the new page
  // is seen from its picture down.
  //
  // It runs once the turn has landed, not when it starts: a smooth scroll
  // started with the turn was cancelled by the turn's own layout changes.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const shownPageRef = useRef(displayPage);
  useEffect(() => {
    if (shownPageRef.current === displayPage) {
      return;
    }
    shownPageRef.current = displayPage;
    const root = rootRef.current;
    if (!root || !window.matchMedia?.("(max-width: 639px)").matches) {
      return;
    }
    // "In view" means below the sticky site header (the reader's
    // scroll-margin-top), not merely below the top of the window: from the
    // bottom of the share page the reader's top sat under the header.
    const headerClearance = parseFloat(getComputedStyle(root).scrollMarginTop) || 0;
    if (root.getBoundingClientRect().top >= headerClearance - 1) {
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  }, [displayPage]);

  const { active, overlayRef, startTurn, startDrag, moveDrag, endDrag } =
    useTurnMotion({ onCommit: handleTurnCommit });
  const turnSpec = active?.spec ?? null;

  useEffect(() => {
    setFontSize(getStoredReaderFontSize());
  }, []);

  const changeFontSize = (size: ReaderFontSize) => {
    setFontSize(size);
    storeReaderFontSize(size);
  };

  const textClassName = READER_FONT_SIZE_TEXT_CLASSNAMES[fontSize];

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(max-width: 639px)");
    const updateIsMobile = () => setIsMobile(mql.matches);
    updateIsMobile();
    mql.addEventListener("change", updateIsMobile);
    return () => mql.removeEventListener("change", updateIsMobile);
  }, []);

  // Editable state
  const [localPages, setLocalPages] = useState<PageData[]>(pages);
  const [localTitle, setLocalTitle] = useState(title);
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [editTitleValue, setEditTitleValue] = useState(title);
  const [savingPage, setSavingPage] = useState(false);
  const [savingTitle, setSavingTitle] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => { setLocalPages(pages); }, [pages]);
  // Set once the owner replaces or restores the cover here; until then the
  // cover comes from the props.
  const [coverOverride, setCoverOverride] = useState<{ path: string | null; uploaded: boolean } | null>(null);
  useEffect(() => {
    setLocalTitle(title);
    setEditTitleValue(title);
  }, [title]);

  // A photo upload in flight locks the reader like an open edit does: no page
  // turns (its result belongs to the picture on screen) and no Esc-to-close.
  const [imageBusy, setImageBusy] = useState(false);
  const editingText = editingPageId !== null || editingTitle || editingProfile;
  const isEditing = editingText || imageBusy;

  const totalPages = localPages.length;
  const nextPage = getViewerPageStep(displayPage, 1, totalPages, isMobile, profile?.position);
  const prevPage = getViewerPageStep(displayPage, -1, totalPages, isMobile, profile?.position);
  const onProfilePage = displayPage === PROFILE_PAGE;
  const visiblePage = turnSpec ? turnSpec.underlayPage : displayPage;
  const displaySpread = getViewerSpread(displayPage, totalPages, isMobile);
  const visibleSpread = getViewerSpread(visiblePage, totalPages, isMobile);
  const isOnCover = displayPage === -1;
  const visibleIsOnCover = visibleSpread.kind === "cover";
  const visibleSheets: ViewerSheetPair | null =
    !isMobile && visibleSpread.kind === "spread"
      ? turnSpec?.underlaySheets ??
        getSpreadSheets(visibleSpread.leftIndex, totalPages)
      : null;
  const primaryPage =
    visibleSpread.kind === "spread"
      ? localPages[visibleSpread.leftIndex] ?? null
      : null;
  const pageLabel = getViewerPageLabel(displayPage, totalPages, isMobile);

  // Where the text of the page being turned away from was scrolled to. The
  // turning leaf shows it from there (not from the top), and a turn that falls
  // back puts the reader where they were.
  const [scrollMemory, setScrollMemory] = useState<ScrollMemory | null>(null);
  const rememberScroll = useCallback(() => {
    const page = displayPage >= 0 ? localPages[displayPage] : undefined;
    const caption = shellRef.current?.querySelector<HTMLElement>(".mobile-book-page__caption");
    setScrollMemory(page && caption ? { pageId: page.id, top: caption.scrollTop } : null);
  }, [displayPage, localPages]);
  const scrollTopFor = (pageId: string) =>
    scrollMemory?.pageId === pageId ? scrollMemory.top : 0;

  const goToPage = useCallback(
    (newPage: number) => {
      if (turnSpec || isEditing) {
        return;
      }

      if (displayPage === PROFILE_PAGE || newPage === PROFILE_PAGE) {
        setDisplayPage(newPage);
        return;
      }

      const spec = getViewerTurnSpec(displayPage, newPage, totalPages, isMobile);
      if (!spec) {
        return;
      }

      rememberScroll();
      startTurn(spec, getTurnMotionConfig(spec, isMobile));
    },
    [displayPage, totalPages, turnSpec, isEditing, isMobile, startTurn, rememberScroll]
  );

  const goNext = () => {
    if (nextPage !== displayPage) goToPage(nextPage);
  };
  const goPrev = () => {
    if (prevPage !== displayPage) goToPage(prevPage);
  };

  // Drag-to-turn. The leaf follows the pointer and lands (or falls back) when
  // it is let go: the desktop grabs a page edge, a phone swipes anywhere on
  // the page. Nothing is captured on press — capture re-targets the click of a
  // plain tap (the 3D shelf lesson).
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => dragCleanupRef.current?.(), []);

  /**
   * Starts a turn that follows the pointer from startX. direction 1 turns to
   * the next page, -1 to the previous one. Returns false when there is no page
   * that way (or a turn is already running).
   *
   * captureOnShell: a phone swipe. The element the finger pressed (the
   * picture, the text, the cover) is replaced as soon as the drag starts —
   * the page underneath switches to the one being turned to. A touch keeps
   * targeting the node it started on, and WebKit can then stop delivering the
   * pointer's moves and lift to the window: the leaf would hang half-turned
   * and the buttons stay disabled. Once the gesture is known to be a swipe
   * (never a tap, so no click to re-target), the pointer is captured on the
   * shell, which stays in the document.
   */
  const followPointer = (
    pointerId: number,
    startX: number,
    currentX: number,
    direction: 1 | -1,
    captureOnShell = false,
    pressed: EventTarget | null = null
  ): boolean => {
    const targetPage = direction === 1 ? nextPage : prevPage;
    if (targetPage === displayPage) return false;

    // The profile is its own reading stop. Keep the illustrated spreads and
    // their page indices intact when entering or leaving it.
    if (onProfilePage || targetPage === PROFILE_PAGE) {
      const distance = Math.max(SWIPE_SLOP, (shellRef.current?.clientWidth ?? 360) * 0.16);
      const finish = (event: PointerEvent) => {
        if (event.pointerId !== pointerId) return;
        cleanup();
        if (event.type === "pointerup" && (startX - event.clientX) * direction >= distance) goToPage(targetPage);
      };
      const cleanup = () => {
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        dragCleanupRef.current = null;
      };
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
      dragCleanupRef.current = cleanup;
      return true;
    }

    const spec = getViewerTurnSpec(displayPage, targetPage, totalPages, isMobile);
    if (!spec) return false;

    const shell = shellRef.current;
    const shellWidth = shell?.clientWidth ?? 600;
    const span = Math.max(shellWidth * 0.75, 1);

    if (captureOnShell && shell && typeof shell.setPointerCapture === "function") {
      try {
        shell.setPointerCapture(pointerId);
      } catch {
        // The pointer is already gone (lifted between events): the window
        // listeners below still see whatever comes next.
      }
    }

    rememberScroll();
    if (!startDrag(spec, getTurnMotionConfig(spec, isMobile))) return false;
    moveDrag(((startX - currentX) * direction) / span);

    // The same event can reach both the pressed element and the window (it
    // bubbles while the element is still in the document); handle each once.
    let lastEvent: Event | null = null;
    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || ev === lastEvent) return;
      lastEvent = ev;
      moveDrag(((startX - ev.clientX) * direction) / span);
    };
    let finished = false;
    const handleUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || finished) return;
      finished = true;
      cleanup();
      endDrag();
    };
    // Losing the capture without a lift (the browser took the gesture over)
    // ends the turn too, instead of leaving it hanging. Only the shell's own
    // loss counts: taking the capture makes the pressed element (the cover
    // art, the text) lose its implicit capture, and that event bubbles up
    // here — reacting to it dropped the leaf the moment the swipe began.
    const handleLostCapture = (ev: PointerEvent) => {
      if (ev.target !== shell) return;
      handleUp(ev);
    };
    // Belt and braces for WebKit: if the capture does not take before the
    // pressed element is swapped out, the touch's events still go to that
    // (detached) element — listen there too, so the turn always ends.
    const targets: EventTarget[] = pressed && pressed !== window ? [window, pressed] : [window];
    const cleanup = () => {
      for (const target of targets) {
        target.removeEventListener("pointermove", handleMove as EventListener);
        target.removeEventListener("pointerup", handleUp as EventListener);
        target.removeEventListener("pointercancel", handleUp as EventListener);
      }
      shell?.removeEventListener("lostpointercapture", handleLostCapture);
      dragCleanupRef.current = null;
    };
    for (const target of targets) {
      target.addEventListener("pointermove", handleMove as EventListener);
      target.addEventListener("pointerup", handleUp as EventListener);
      target.addEventListener("pointercancel", handleUp as EventListener);
    }
    shell?.addEventListener("lostpointercapture", handleLostCapture);
    dragCleanupRef.current = cleanup;
    return true;
  };

  // Desktop: grab the page edge and pull.
  const beginDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    direction: 1 | -1
  ) => {
    if (turnSpec || isEditing || dragCleanupRef.current) return;
    event.preventDefault();
    followPointer(event.pointerId, event.clientX, event.clientX, direction);
  };

  // Phone: swipe the page sideways. Nothing happens until the finger has
  // clearly gone sideways; a vertical move is left to the browser, which
  // scrolls the page text (touch-action: pan-y on the shell).
  const handleSwipeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isMobile || turnSpec || isEditing || dragCleanupRef.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (
      event.target instanceof Element &&
      event.target.closest("button, a, input, textarea, select")
    ) {
      return;
    }

    const { pointerId, clientX: startX, clientY: startY, target: pressed } = event;
    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.abs(dx) < SWIPE_SLOP && Math.abs(dy) < SWIPE_SLOP) return;
      cleanup();
      if (Math.abs(dx) <= Math.abs(dy) * SWIPE_HORIZONTAL_RATIO) return;
      // Finger moving left brings the next page in, as in a paper book.
      followPointer(pointerId, startX, ev.clientX, dx < 0 ? 1 : -1, true, pressed);
    };
    const handleEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      dragCleanupRef.current = null;
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    dragCleanupRef.current = cleanup;
  };

  // Page text editing
  const startEditPage = (page: PageData) => {
    setEditingPageId(page.id);
    setEditText(page.text);
    setErrorMessage(null);
  };

  // Where keyboard focus goes once an edit closes: back to its 編集 button
  // (data-edit-target). The field that had focus is unmounted, and focus
  // otherwise fell to <body>.
  const pendingFocusRef = useRef<string | null>(null);

  const cancelEditPage = () => {
    pendingFocusRef.current = editingPageId;
    setEditingPageId(null);
    setEditText("");
    setErrorMessage(null);
  };

  const savePageText = async (pageId: string) => {
    if (!bookId) return;
    setSavingPage(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/books/${bookId}/pages/${pageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: editText }),
      });
      const json = await readApiResponse(res);
      if (json.success) {
        setLocalPages((prev) =>
          prev.map((p) => (p.id === pageId ? { ...p, text: editText } : p))
        );
        pendingFocusRef.current = pageId;
        setEditingPageId(null);
        setEditText("");
        onPageSaved?.(pageId, editText);
      } else {
        setErrorMessage(json.error ?? t("saveFailed"));
      }
    } catch (err) {
      console.error("Failed to save page text:", err);
      setErrorMessage(tCommon("errors.network"));
    } finally {
      setSavingPage(false);
    }
  };

  // Title editing
  const startEditTitle = () => {
    setEditingTitle(true);
    setEditTitleValue(localTitle);
    setErrorMessage(null);
  };

  const cancelEditTitle = () => {
    pendingFocusRef.current = "title";
    setEditingTitle(false);
    setEditTitleValue(localTitle);
    setErrorMessage(null);
  };

  const closeProfileEditor = () => {
    pendingFocusRef.current = "profile";
    setEditingProfile(false);
    setErrorMessage(null);
  };

  const saveProfile = async (draft: BookProfile) => {
    if (!bookId || savingProfile) return;
    setSavingProfile(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/books/${bookId}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = await readApiResponse(res);
      if (!json.success) {
        setErrorMessage(json.error ?? t("saveFailed"));
        return;
      }
      const saved: BookProfile | null = json.data.profile;
      onProfileSaved?.(saved);
      setDisplayPage((page) => saved ? PROFILE_PAGE : page === PROFILE_PAGE ? -1 : page);
      closeProfileEditor();
    } catch {
      setErrorMessage(tCommon("errors.network"));
    } finally {
      setSavingProfile(false);
    }
  };

  useEffect(() => {
    const target = pendingFocusRef.current;
    if (isEditing || !target) {
      return;
    }
    pendingFocusRef.current = null;
    const buttons = rootRef.current?.querySelectorAll<HTMLElement>("[data-edit-target]") ?? [];
    Array.from(buttons)
      .find((button) => button.dataset.editTarget === target)
      ?.focus({ preventScroll: true });
  }, [isEditing]);

  // Esc while an edit is open cancels that edit — wherever focus is inside the
  // reader (the field, its 保存 / 取消 buttons). It must not reach the shelf's
  // sheet, which closes on Esc and would throw the typed text away; the sheet
  // also checks data-editing for focus that left the reader.
  const handleReaderKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isEditing && profile && !event.altKey && !event.ctrlKey && !event.metaKey &&
      (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      if (event.key === "ArrowRight") goNext();
      else goPrev();
      return;
    }
    if (event.key !== "Escape" || !isEditing || event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    // While the save is on its way (page text waits for moderation, seconds),
    // 取消 is disabled; Esc must not slip past that and drop the text.
    if (savingTitle || savingPage || savingProfile) return;
    if (editingTitle) cancelEditTitle();
    if (editingPageId !== null) cancelEditPage();
    if (editingProfile) closeProfileEditor();
  };

  const saveTitleEdit = async () => {
    if (!bookId) return;
    setSavingTitle(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/books/${bookId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitleValue }),
      });
      const json = await readApiResponse(res);
      if (json.success) {
        setLocalTitle(json.data.title);
        pendingFocusRef.current = "title";
        setEditingTitle(false);
        onTitleSaved?.(json.data.title);
      } else {
        setErrorMessage(json.error ?? t("saveFailed"));
      }
    } catch (err) {
      console.error("Failed to save title:", err);
      setErrorMessage(tCommon("errors.network"));
    } finally {
      setSavingTitle(false);
    }
  };

  const renderEditableTextBody = (page: PageData): ReactNode =>
    editable && editingPageId === page.id ? (
      <div className="flex flex-col gap-2">
        <textarea
          value={editText}
          onChange={(e) => setEditText(e.target.value)}
          maxLength={MAX_PAGE_TEXT_LENGTH}
          rows={4}
          aria-label={t("editBodyAria", { pageNumber: page.pageIndex + 1 })}
          className="book-edit-textarea w-full resize-none rounded-lg border border-charcoal-light/30 bg-white px-2 py-1 text-sm text-charcoal focus:outline-hidden focus:ring-2 focus:ring-lavender"
          autoFocus
        />
        <div className="flex items-center justify-between">
          <span className={`text-xs ${editText.length >= MAX_PAGE_TEXT_LENGTH ? "text-red-500" : "text-charcoal-light/60"}`}>
            {editText.length} / {MAX_PAGE_TEXT_LENGTH}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => savePageText(page.id)}
              disabled={savingPage || editText.trim().length === 0}
              className="book-edit-action rounded-lg bg-lavender p-1.5 text-white hover:bg-lavender/80 disabled:opacity-40"
              title={t("save")}
              aria-label={t("save")}
            >
              <CheckIcon size={16} />
            </button>
            <button
              type="button"
              onClick={cancelEditPage}
              disabled={savingPage}
              className="book-edit-action rounded-lg bg-charcoal-light/20 p-1.5 text-charcoal hover:bg-charcoal-light/30 disabled:opacity-40"
              title={t("cancel")}
              aria-label={t("cancel")}
            >
              <XMarkIcon size={16} />
            </button>
          </div>
        </div>
      </div>
    ) : (
      <div>
        {editable && editingPageId === null && (
          <div className="mb-2 flex justify-end">
            <button
              type="button"
              onClick={() => startEditPage(page)}
              className="edit-affordance"
              data-edit-target={page.id}
              title={t("editBodyTooltip")}
              aria-label={t("editBodyAria", { pageNumber: page.pageIndex + 1 })}
            >
              <PencilIcon size={14} />
              {/* What it edits, not just "編集": the owner looks for where to fix the text. */}
              <span>{t("editBodyLabel")}</span>
            </button>
          </div>
        )}
        <p className={`select-none ${textClassName}`.trim()}>
          {page.text}
        </p>
      </div>
    );

  const canGoNext = nextPage !== displayPage;
  const canGoPrev = prevPage !== displayPage;
  // The cover never borrows a page's current picture: which picture stands in
  // for a missing cover is the server's call (resolveCoverImagePath).
  const coverArt = (coverOverride ? coverOverride.path : coverImagePath) ?? null;
  const coverIsUploaded = coverOverride ? coverOverride.uploaded : coverUploaded;

  // The picture the owner can replace right now: the cover, the phone's page,
  // or the illustration half of the desktop spread (none on the closing sheet).
  let imageTarget: OwnerImageTarget | null = null;
  if (editable && bookId) {
    if (isOnCover) {
      imageTarget = { kind: "cover", uploaded: coverIsUploaded };
    } else if (displaySpread.kind === "spread") {
      const sheets = getSpreadSheets(displaySpread.leftIndex, totalPages);
      const imageSheet = [sheets.left, sheets.right].find((sheet) => sheet.mode === "image");
      const page = isMobile
        ? localPages[displaySpread.leftIndex]
        : imageSheet && imageSheet.mode === "image"
          ? localPages[imageSheet.pageIndex]
          : undefined;
      if (page) {
        imageTarget = {
          kind: "page",
          pageId: page.id,
          pageNumber: page.pageIndex + 1,
          uploaded: page.imageUploaded === true,
        };
      }
    }
  }

  const handleImageChanged = (target: OwnerImageTarget, change: OwnerImageChange) => {
    if (target.kind === "cover") {
      setCoverOverride({ path: change.imagePath, uploaded: change.uploaded });
      onCoverImageChanged?.(change);
      return;
    }
    setLocalPages((previous) =>
      previous.map((page) =>
        page.id === target.pageId
          ? {
              ...page,
              imagePath: change.imagePath,
              imageUploaded: change.uploaded,
            }
          : page
      )
    );
    onPageImageChanged?.(target.pageId, change);
  };

  // On a phone (≤639px, see globals.css) the whole reader is one screen tall
  // (--reader-h, set by the page that holds it): text size, then the page,
  // then ← page →. A long page scrolls inside its text box; the page itself
  // never pushes the buttons off the screen.
  return (
    <div
      ref={rootRef}
      className="book-viewer flex flex-col gap-6"
      // Which reader is live (set after mount from the 639px media query).
      // Swipes are only followed in the phone layout.
      data-layout={isMobile ? "phone" : "wide"}
      // An edit is open: the shelf's sheet must not close on Esc.
      data-editing={isEditing ? "true" : undefined}
      onKeyDown={handleReaderKeyDown}
    >
      <div className="book-viewer__toolbar flex flex-wrap items-center justify-end gap-2">
        {editable && bookId && (
          <button type="button" className="edit-affordance" data-edit-target="profile" disabled={!!turnSpec || isEditing}
            onClick={() => { setErrorMessage(null); setEditingProfile(true); }}>
            <PencilIcon size={14} />
            {tProfile("edit")}
          </button>
        )}
        {editable && bookId && (
          <OwnerImageTools
            bookId={bookId}
            target={imageTarget}
            disabled={turnSpec !== null || editingText}
            onChanged={handleImageChanged}
            onBusyChange={setImageBusy}
          />
        )}
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-charcoal-light">{t("fontSizeLabel")}</span>
          <div className="inline-flex rounded-full border border-charcoal/15 bg-white p-0.5" role="group" aria-label={t("fontSizeGroupAria")}>
            {READER_FONT_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => changeFontSize(size)}
                aria-pressed={fontSize === size}
                className={`rounded-full px-3 py-1 text-sm font-bold transition-colors ${
                  fontSize === size
                    ? "bg-charcoal text-white"
                    : "text-charcoal-light hover:text-charcoal"
                }`}
              >
                {t(`fontSize.${size}`)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div
        ref={shellRef}
        className="book-page picture-book-shell"
        onPointerDown={handleSwipeStart}
      >
        <div className="book-viewer__stage h-auto">
          {editingProfile ? (
            <BookProfileEditor profile={profile} shared={profileShared} saving={savingProfile} onSave={saveProfile} onCancel={closeProfileEditor} />
          ) : onProfilePage && profile ? (
            <BookProfilePage profile={profile} authorName={authorName} textClassName={textClassName} />
          ) : visibleIsOnCover ? (
            <CoverFace
              title={localTitle}
              coverImagePath={coverArt}
              authorName={authorName}
              volumeLabel={volumeLabel}
              cloth={cloth}
              editable={editable}
              isEditingTitle={editingTitle}
              editTitleValue={editTitleValue}
              onStartTitleEdit={startEditTitle}
              onChangeTitle={setEditTitleValue}
              onSaveTitle={saveTitleEdit}
              onCancelTitleEdit={cancelEditTitle}
              isSaving={savingTitle}
            />
          ) : primaryPage && isMobile ? (
            <div className="mobile-book-page-frame rounded-[10px] overflow-hidden">
              {/* A new page starts at the top of its text; a turn that fell back
                  returns to where the reader was (scrollMemory). */}
              <MobileBookPage
                key={primaryPage.id}
                page={primaryPage}
                textClassName={textClassName}
                initialScrollTop={scrollTopFor(primaryPage.id)}
                renderTextBody={editable ? renderEditableTextBody : undefined}
              />
            </div>
          ) : visibleSheets ? (
            <div
              className="picture-book-spread rounded-[6px] overflow-hidden aspect-[8/5.2] h-auto min-h-[180px] sm:min-h-[420px]"
            >
              <div className="picture-book-gutter" />
              <SpreadSheet
                sheet={visibleSheets.left}
                side="left"
                pages={localPages}
                textClassName={textClassName}
                renderTextBody={renderEditableTextBody}
              />
              <SpreadSheet
                sheet={visibleSheets.right}
                side="right"
                pages={localPages}
                textClassName={textClassName}
                renderTextBody={renderEditableTextBody}
              />
            </div>
          ) : null}
        </div>
        {!isMobile && !isEditing && (
          <>
            {canGoNext && (
              <div
                className="page-drag-zone page-drag-zone--next"
                aria-hidden="true"
                onPointerDown={(e) => beginDrag(e, 1)}
              />
            )}
            {canGoPrev && (
              <div
                className="page-drag-zone page-drag-zone--prev"
                aria-hidden="true"
                onPointerDown={(e) => beginDrag(e, -1)}
              />
            )}
          </>
        )}
        {active && (
          <PageTurnOverlay
            ref={overlayRef}
            spec={active.spec}
            segments={active.config.segments}
            title={localTitle}
            pages={localPages}
            isMobile={isMobile}
            textClassName={textClassName}
            coverImagePath={coverArt}
            authorName={authorName}
            volumeLabel={volumeLabel}
            cloth={cloth}
            scrollTopFor={scrollTopFor}
          />
        )}
      </div>

      {errorMessage && (
        <p role="alert" className="text-center text-sm text-red-700">{errorMessage}</p>
      )}

      <div className="book-viewer__nav flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goPrev}
          aria-label={t("prev")}
          disabled={!canGoPrev || turnSpec !== null || isEditing}
          className="btn-secondary book-viewer__turn px-6 py-3 disabled:opacity-30"
        >
          <ChevronLeftIcon className="book-viewer__chevron w-5 h-5" />
          <span className="book-viewer__arrow"><LineArrow direction={-1} /></span>
          <span className="book-viewer__turn-label">{t("prev")}</span>
        </button>

        <span className="book-viewer__label text-charcoal-light text-sm sm:text-base font-bold bg-lavender/10 px-4 py-1 rounded-full">
          <span className="book-viewer__page">{onProfilePage ? tProfile("heading") : isOnCover ? t("coverLabel") : pageLabel}</span>
          {isOnCover && canGoNext && (
            <span className="book-viewer__hint">{t("swipeHint")}</span>
          )}
        </span>

        <button
          type="button"
          onClick={goNext}
          aria-label={t("next")}
          disabled={!canGoNext || turnSpec !== null || isEditing}
          className="btn-secondary book-viewer__turn px-6 py-3 disabled:opacity-30"
        >
          <span className="book-viewer__turn-label">{t("next")}</span>
          <span className="book-viewer__arrow"><LineArrow direction={1} /></span>
          <ChevronRightIcon className="book-viewer__chevron w-5 h-5" />
        </button>
      </div>
      {showShareButton && bookId && (
        <div className="flex justify-center gap-4 mt-2">
          <a href={`/library`} className="btn-secondary">
            {tCommon("myLibrary")}
          </a>
        </div>
      )}
    </div>
  );
}
