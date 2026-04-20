"use client";

import type { CSSProperties } from "react";
import { useCallback, useEffect, useState } from "react";
import CoverFace from "./CoverFace";
import NarrationPlayer from "./NarrationPlayer";
import PageTurnOverlay from "./PageTurnOverlay";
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
  getSpreadNarrationText,
  getViewerPageLabel,
  getViewerSpread,
  getViewerTurnSpec,
  type ViewerTurnSpec,
} from "@/lib/bookLayout";
import { MAX_PAGE_TEXT_LENGTH, MAX_TITLE_LENGTH } from "@/lib/validation";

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
  const [displayPage, setDisplayPage] = useState(-1); // -1 = cover
  const [turnSpec, setTurnSpec] = useState<ViewerTurnSpec | null>(null);
  const [isMobile, setIsMobile] = useState(false);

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

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobile(mediaQuery.matches);
    sync();
    mediaQuery.addEventListener("change", sync);
    return () => mediaQuery.removeEventListener("change", sync);
  }, []);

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
  const leftPage =
    visibleSpread.kind === "spread" ? localPages[visibleSpread.leftIndex] : null;
  const rightPage =
    visibleSpread.kind === "spread" && visibleSpread.rightIndex !== null
      ? localPages[visibleSpread.rightIndex]
      : null;
  const primaryPage = leftPage ?? rightPage ?? null;
  const displayLeftPage =
    displaySpread.kind === "spread" ? localPages[displaySpread.leftIndex] : null;
  const displayRightPage =
    displaySpread.kind === "spread" && displaySpread.rightIndex !== null
      ? localPages[displaySpread.rightIndex]
      : null;
  const pageLabel = getViewerPageLabel(displayPage, totalPages, isMobile);
  const narrationText = getSpreadNarrationText(displayLeftPage, displayRightPage);

  const goToPage = useCallback(
    (newPage: number) => {
      if (turnSpec || isEditing) {
        return;
      }

      const nextTurnSpec = getViewerTurnSpec(
        displayPage,
        newPage,
        totalPages,
        isMobile
      );

      if (!nextTurnSpec) {
        return;
      }

      setTurnSpec(nextTurnSpec);
    },
    [displayPage, isMobile, totalPages, turnSpec, isEditing]
  );

  const handleTurnComplete = useCallback(() => {
    setTurnSpec((activeTurnSpec) => {
      if (activeTurnSpec) {
        setDisplayPage(activeTurnSpec.commitPage);
      }
      return null;
    });
  }, []);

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

  // Touch swipe
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    if (isEditing) return;
    setTouchStartX(e.touches[0].clientX);
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (isEditing || touchStartX === null) return;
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
      const json = await res.json();
      if (json.success) {
        setLocalPages((prev) =>
          prev.map((p) =>
            p.id === pageId ? { ...p, text: editText, narration: editText } : p
          )
        );
        setEditingPageId(null);
        setEditText("");
      } else {
        setErrorMessage(json.error ?? "保存に失敗しました");
      }
    } catch {
      setErrorMessage("通信エラーが発生しました");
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
      const json = await res.json();
      if (json.success) {
        setLocalTitle(json.data.title);
        setEditingTitle(false);
      } else {
        setErrorMessage(json.error ?? "保存に失敗しました");
      }
    } catch {
      setErrorMessage("通信エラーが発生しました");
    } finally {
      setSavingTitle(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div
        className="book-page picture-book-shell overflow-hidden"
        style={{ "--page-edge-opacity": visibleIsOnCover ? "0" : "1" } as CSSProperties}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="min-h-[420px] sm:min-h-[560px]">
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
          ) : primaryPage ? (
            <div
              className={`picture-book-spread ${isMobile ? "picture-book-spread--mobile" : ""} min-h-[420px] sm:min-h-[560px]`}
            >
              {!isMobile && <div className="picture-book-gutter" />}
              {[leftPage, rightPage]
                .filter((page): page is PageData => Boolean(page))
                .map((page, index) => (
                  <article key={page.id} className={`picture-book-sheet ${index === 1 ? "picture-book-sheet--right" : ""}`}>
                    <div className="picture-book-sheet__art">
                      {page.imagePath ? (
                        <img
                          src={page.imagePath}
                          alt={`${page.pageIndex + 1}ページ目のイラスト`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-charcoal-light">
                          イラストを準備中
                        </div>
                      )}
                    </div>
                    <div className="picture-book-sheet__body flex h-full flex-col">
                      {editable && editingPageId === page.id ? (
                        <div className="flex flex-col gap-2">
                          <textarea
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            maxLength={MAX_PAGE_TEXT_LENGTH}
                            rows={4}
                            className="w-full resize-none rounded-lg border border-charcoal-light/30 bg-washi px-2 py-1 text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-lavender"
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
                                title="保存"
                              >
                                <CheckIcon size={16} />
                              </button>
                              <button
                                onClick={cancelEditPage}
                                disabled={savingPage}
                                className="rounded-lg bg-charcoal-light/20 p-1.5 text-charcoal hover:bg-charcoal-light/30 disabled:opacity-40"
                                title="キャンセル"
                              >
                                <XMarkIcon size={16} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="relative">
                          <p className="text-base sm:text-lg leading-relaxed text-charcoal">
                            {page.text}
                          </p>
                          {editable && editingPageId === null && (
                            <button
                              onClick={() => startEditPage(page)}
                              className="absolute -right-1 -top-1 rounded-lg p-1 text-charcoal-light/50 hover:bg-charcoal-light/10 hover:text-charcoal"
                              title="本文を編集"
                            >
                              <PencilIcon size={14} />
                            </button>
                          )}
                        </div>
                      )}
                      <div className="mt-auto pt-5 text-xs font-bold tracking-[0.25em] text-charcoal-light/70">
                        PAGE {page.pageIndex + 1}
                      </div>
                    </div>
                  </article>
                ))}
              {!isMobile && rightPage === null && (
                <article className="picture-book-sheet picture-book-sheet--blank">
                  <div className="picture-book-sheet__body flex items-center justify-center">
                    <p className="text-sm uppercase tracking-[0.3em] text-charcoal-light/50">
                      The End
                    </p>
                  </div>
                </article>
              )}
              {isMobile && !leftPage && rightPage && (
                <article className="picture-book-sheet picture-book-sheet--right">
                  <div className="picture-book-sheet__body flex items-center justify-center">
                    <p className="text-sm uppercase tracking-[0.3em] text-charcoal-light/50">
                      The End
                    </p>
                  </div>
                </article>
              )}
            </div>
          ) : null}
        </div>
        {turnSpec && (
          <PageTurnOverlay
            spec={turnSpec}
            title={localTitle}
            pages={localPages}
            isMobile={isMobile}
            onComplete={handleTurnComplete}
          />
        )}
      </div>

      {errorMessage && (
        <p className="text-center text-sm text-red-500">{errorMessage}</p>
      )}

      <div className="flex items-center justify-between gap-3">
        <button
          onClick={goPrev}
          disabled={isOnCover || turnSpec !== null || isEditing}
          className="btn-secondary px-6 py-3 disabled:opacity-30"
        >
          <ChevronLeftIcon className="w-5 h-5" />
          まえ
        </button>

        <span className="text-charcoal-light text-sm sm:text-base font-bold bg-lavender/10 px-4 py-1 rounded-full">
          {pageLabel}
        </span>

        <button
          onClick={goNext}
          disabled={displayPage >= totalPages - 1 || turnSpec !== null || totalPages === 0 || isEditing}
          className="btn-secondary px-6 py-3 disabled:opacity-30"
        >
          つぎ
          <ChevronRightIcon className="w-5 h-5" />
        </button>
      </div>

      {narrationText && <NarrationPlayer text={narrationText} />}

      {showShareButton && bookId && (
        <div className="flex justify-center gap-4 mt-2">
          <a href={`/library`} className="btn-secondary">
            マイライブラリ
          </a>
        </div>
      )}
    </div>
  );
}
