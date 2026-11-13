"use client";

import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import CoverFace from "./CoverFace";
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
  getNextViewerPage,
  getPrevViewerPage,
  getSpreadSheets,
  getViewerPageLabel,
  getViewerSpread,
  getViewerTurnSpec,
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

interface Props {
  title: string;
  pages: PageData[];
  showShareButton?: boolean;
  bookId?: string;
  editable?: boolean;
}

export default function BookViewer({
  title,
  pages,
  showShareButton = true,
  bookId,
  editable = false,
}: Props) {
  const t = useTranslations("book.viewer");
  const tCommon = useTranslations("common");
  const [displayPage, setDisplayPage] = useState(-1); // -1 = cover
  const [isMobile, setIsMobile] = useState(false);
  const [fontSize, setFontSize] = useState<ReaderFontSize>("medium");

  const handleTurnCommit = useCallback((spec: ViewerTurnSpec) => {
    setDisplayPage(spec.commitPage);
  }, []);

  // On a phone a page is taller than the screen, and the reader turns it from
  // the bottom. Without this the next page appeared scrolled halfway down,
  // its picture and first lines already off the top.
  //
  // It runs once the turn has landed, not when it starts: a smooth scroll
  // started with the turn was cancelled by the turn's own layout changes.
  const shellRef = useRef<HTMLDivElement | null>(null);
  const shownPageRef = useRef(displayPage);
  useEffect(() => {
    if (shownPageRef.current === displayPage) {
      return;
    }
    shownPageRef.current = displayPage;
    const shell = shellRef.current;
    if (!shell || !window.matchMedia?.("(max-width: 639px)").matches) {
      return;
    }
    if (shell.getBoundingClientRect().top >= 0) {
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    shell.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => { setLocalPages(pages); }, [pages]);
  useEffect(() => {
    setLocalTitle(title);
    setEditTitleValue(title);
  }, [title]);

  const isEditing = editingPageId !== null || editingTitle;

  const totalPages = localPages.length;
  const visiblePage = turnSpec ? turnSpec.underlayPage : displayPage;
  const displaySpread = getViewerSpread(displayPage, totalPages, isMobile);
  const visibleSpread = getViewerSpread(visiblePage, totalPages, isMobile);
  const isOnCover = displaySpread.kind === "cover";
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

  const goToPage = useCallback(
    (newPage: number) => {
      if (turnSpec || isEditing) {
        return;
      }

      const spec = getViewerTurnSpec(displayPage, newPage, totalPages, isMobile);
      if (!spec) {
        return;
      }

      startTurn(spec, getTurnMotionConfig(spec, isMobile));
    },
    [displayPage, totalPages, turnSpec, isEditing, isMobile, startTurn]
  );

  const goNext = () => {
    if (isEditing) return;
    const nextPage = getNextViewerPage(displayPage, totalPages, isMobile);
    if (nextPage !== displayPage) goToPage(nextPage);
  };
  const goPrev = () => {
    if (isEditing) return;
    const prevPage = getPrevViewerPage(displayPage, isMobile);
    if (prevPage !== displayPage) goToPage(prevPage);
  };

  // Interactive drag-to-turn (desktop): grab the page edge and pull
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => dragCleanupRef.current?.(), []);

  const beginDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    direction: 1 | -1
  ) => {
    if (turnSpec || isEditing) return;

    const targetPage =
      direction === 1
        ? getNextViewerPage(displayPage, totalPages, isMobile)
        : getPrevViewerPage(displayPage, isMobile);
    if (targetPage === displayPage) return;

    const spec = getViewerTurnSpec(displayPage, targetPage, totalPages, isMobile);
    if (!spec) return;

    event.preventDefault();
    const startX = event.clientX;
    const shellWidth = shellRef.current?.clientWidth ?? 600;
    const span = Math.max(shellWidth * 0.75, 1);

    if (!startDrag(spec, getTurnMotionConfig(spec, isMobile))) return;

    const handleMove = (ev: PointerEvent) => {
      moveDrag(((startX - ev.clientX) * direction) / span);
    };
    const handleUp = () => {
      cleanup();
      endDrag();
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      dragCleanupRef.current = null;
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    dragCleanupRef.current = cleanup;
  };

  // Touch swipe (mobile)
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    if (isEditing || turnSpec) return;
    setTouchStartX(e.touches[0].clientX);
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (isEditing || turnSpec || touchStartX === null) return;
    const diff = e.changedTouches[0].clientX - touchStartX;
    if (diff > 60) goPrev();
    else if (diff < -60) goNext();
    setTouchStartX(null);
  };

  // Page text editing
  const startEditPage = (page: PageData) => {
    setEditingPageId(page.id);
    setEditText(page.text);
    setErrorMessage(null);
  };

  const cancelEditPage = () => {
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
        setEditingPageId(null);
        setEditText("");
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
    setEditingTitle(false);
    setEditTitleValue(localTitle);
    setErrorMessage(null);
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
        setEditingTitle(false);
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
          className="w-full resize-none rounded-lg border border-charcoal-light/30 bg-white px-2 py-1 text-sm text-charcoal focus:outline-hidden focus:ring-2 focus:ring-lavender"
          autoFocus
        />
        <div className="flex items-center justify-between">
          <span className={`text-xs ${editText.length >= MAX_PAGE_TEXT_LENGTH ? "text-red-500" : "text-charcoal-light/60"}`}>
            {editText.length} / {MAX_PAGE_TEXT_LENGTH}
          </span>
          <div className="flex gap-1">
            <button
              onClick={() => savePageText(page.id)}
              disabled={savingPage || editText.trim().length === 0}
              className="rounded-lg bg-lavender p-1.5 text-white hover:bg-lavender/80 disabled:opacity-40"
              title={t("save")}
            >
              <CheckIcon size={16} />
            </button>
            <button
              onClick={cancelEditPage}
              disabled={savingPage}
              className="rounded-lg bg-charcoal-light/20 p-1.5 text-charcoal hover:bg-charcoal-light/30 disabled:opacity-40"
              title={t("cancel")}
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
              onClick={() => startEditPage(page)}
              className="edit-affordance"
              title={t("editBodyTooltip")}
              aria-label={t("editBodyAria", { pageNumber: page.pageIndex + 1 })}
            >
              <PencilIcon size={14} />
              <span>{t("edit")}</span>
            </button>
          </div>
        )}
        <p className={`select-none ${textClassName}`.trim()}>
          {page.text}
        </p>
      </div>
    );

  const canGoNext = totalPages > 0 && displayPage < totalPages - 1;
  const canGoPrev = !isOnCover;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-end gap-2">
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
      <div
        ref={shellRef}
        className="book-page picture-book-shell"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="h-auto">
          {visibleIsOnCover ? (
            <CoverFace
              title={localTitle}
              coverImagePath={localPages[0]?.imagePath ?? null}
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
              <MobileBookPage page={primaryPage} textClassName={textClassName} />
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
          />
        )}
      </div>

      {errorMessage && (
        <p role="alert" className="text-center text-sm text-red-700">{errorMessage}</p>
      )}

      <div className="flex items-center justify-between gap-3">
        <button
          onClick={goPrev}
          aria-label={t("prev")}
          disabled={isOnCover || turnSpec !== null || isEditing}
          className="btn-secondary px-6 py-3 disabled:opacity-30"
        >
          <ChevronLeftIcon className="w-5 h-5" />
          {t("prev")}
        </button>

        <span className="text-charcoal-light text-sm sm:text-base font-bold bg-lavender/10 px-4 py-1 rounded-full">
          {isOnCover ? t("coverLabel") : pageLabel}
        </span>

        <button
          onClick={goNext}
          aria-label={t("next")}
          disabled={displayPage >= totalPages - 1 || turnSpec !== null || totalPages === 0 || isEditing}
          className="btn-secondary px-6 py-3 disabled:opacity-30"
        >
          {t("next")}
          <ChevronRightIcon className="w-5 h-5" />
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
