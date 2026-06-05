"use client";

import type { CSSProperties } from "react";
import { useCallback, useEffect, useState } from "react";
import CoverFace from "./CoverFace";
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
  getViewerPageLabel,
  getViewerSpread,
  getViewerTurnSpec,
  type ViewerTurnSpec,
} from "@/lib/bookLayout";
import { MAX_PAGE_TEXT_LENGTH } from "@/lib/validation";

// Ornate vine filigree corner decoration for storybook pages
const FiligreeCorner = ({ className }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 100 100"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M 12,12 L 85,12 M 12,12 L 12,85" strokeWidth="2.5" />
    <path d="M 12,12 Q 35,35 65,15 T 85,45" />
    <path d="M 12,12 Q 35,35 15,65 T 45,85" />
    <path d="M 12,12 C 28,28 38,48 28,68" />
    <path d="M 12,12 C 28,28 48,38 68,28" />
    <circle cx="12" cy="12" r="3.5" fill="currentColor" />
    <circle cx="85" cy="12" r="2.5" fill="currentColor" />
    <circle cx="12" cy="85" r="2.5" fill="currentColor" />
  </svg>
);

// Decorative corner node star/diamond for illustration frames
const ArtCornerDecor = ({ className }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 10 10"
    fill="currentColor"
  >
    <path d="M 5,0 L 7,3 L 10,5 L 7,7 L 5,10 L 3,7 L 0,5 L 3,3 Z" />
  </svg>
);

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
  const displaySpread = getViewerSpread(displayPage, totalPages, false);
  const visibleSpread = getViewerSpread(visiblePage, totalPages, false);
  const isOnCover = displaySpread.kind === "cover";
  const visibleIsOnCover = visibleSpread.kind === "cover";
  const leftPage =
    visibleSpread.kind === "spread" ? localPages[visibleSpread.leftIndex] : null;
  const rightPage =
    visibleSpread.kind === "spread" && visibleSpread.rightIndex !== null
      ? localPages[visibleSpread.rightIndex]
      : null;
  const primaryPage = leftPage ?? rightPage ?? null;
  const pageLabel = getViewerPageLabel(displayPage, totalPages, false);

  const goToPage = useCallback(
    (newPage: number) => {
      if (turnSpec || isEditing) {
        return;
      }

      const nextTurnSpec = getViewerTurnSpec(
        displayPage,
        newPage,
        totalPages,
        false
      );

      if (!nextTurnSpec) {
        return;
      }

      setTurnSpec(nextTurnSpec);
    },
    [displayPage, totalPages, turnSpec, isEditing]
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
    const nextPage = getNextViewerPage(displayPage, totalPages, false);
    if (nextPage !== displayPage) goToPage(nextPage);
  };
  const goPrev = () => {
    if (isEditing) return;
    const prevPage = getPrevViewerPage(displayPage, false);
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
          prev.map((p) => (p.id === pageId ? { ...p, text: editText } : p))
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
        className="book-page picture-book-shell"
        style={{ "--page-edge-opacity": visibleIsOnCover ? "0" : "1" } as CSSProperties}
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
          ) : primaryPage ? (
            <div
              className="picture-book-spread rounded-[18px] overflow-hidden aspect-[8/5.2] h-auto min-h-[180px] sm:min-h-[420px]"
            >
              <div className="picture-book-gutter" />
              {[leftPage, rightPage]
                .filter((page): page is PageData => Boolean(page))
                .map((page, index) => {
                  const pageMode = index === 0 ? "text" : "image";
                  const isImagePage = pageMode === "image";

                  return (
                    <article
                      key={page.id}
                      className={`picture-book-sheet ${
                        index === 1 ? "picture-book-sheet--right" : ""
                      } picture-book-sheet--${pageMode} overflow-hidden h-full relative`.trim()}
                    >
                      {!isImagePage ? (
                        <div className="picture-book-sheet__body picture-book-sheet__body--serif flex h-full flex-col relative">
                          <FiligreeCorner className="picture-book-sheet__decor-corner picture-book-sheet__decor-corner--tl" />
                          <FiligreeCorner className="picture-book-sheet__decor-corner picture-book-sheet__decor-corner--bl" />

                          <div className="picture-book-sheet__chapter picture-book-sheet__chapter--serif">
                            CHAPTER {page.pageIndex + 1}
                          </div>
                          
                          <div className="flex-1 flex flex-col justify-center my-3 z-10">
                            {editable && editingPageId === page.id ? (
                              <div className="flex flex-col gap-2">
                                <textarea
                                  value={editText}
                                  onChange={(e) => setEditText(e.target.value)}
                                  maxLength={MAX_PAGE_TEXT_LENGTH}
                                  rows={4}
                                  className="w-full resize-none rounded-lg border border-charcoal-light/30 bg-white px-2 py-1 text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-lavender"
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
                              <div>
                                {editable && editingPageId === null && (
                                  <div className="mb-2 flex justify-end">
                                    <button
                                      onClick={() => startEditPage(page)}
                                      className="edit-affordance"
                                      title="本文を編集"
                                      aria-label={`${page.pageIndex + 1}ページ目の本文を編集できます`}
                                    >
                                      <PencilIcon size={14} />
                                      <span>編集</span>
                                    </button>
                                  </div>
                                )}
                                <p className="text-charcoal font-serif tracking-wide select-none">
                                  {page.text}
                                </p>
                              </div>
                            )}
                          </div>
                          
                          <div className="mt-auto pt-5 text-xs font-bold tracking-[0.25em] text-charcoal-light/50 font-serif">
                            PAGE {page.pageIndex + 1}
                          </div>
                        </div>
                      ) : (
                        <div className="w-full h-full relative group">
                          {page.imagePath ? (
                            <img
                              src={page.imagePath}
                              alt={`${page.pageIndex + 1}ページ目のイラスト`}
                              className="h-full w-full object-cover select-none"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-sm text-charcoal-light bg-charcoal/5 font-serif">
                              イラストを準備中
                            </div>
                          )}
                          <div className="absolute bottom-4 left-0 right-0 text-center text-[10px] sm:text-xs font-bold tracking-[0.25em] text-white/90 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] font-serif pointer-events-none uppercase">
                            PAGE {page.pageIndex + 1}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              {rightPage === null && (
                <article className="picture-book-sheet picture-book-sheet--blank">
                  <div className="picture-book-sheet__body flex items-center justify-center">
                    <p className="text-sm uppercase tracking-[0.3em] text-charcoal-light/50 font-serif">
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
            isMobile={false}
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
