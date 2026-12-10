"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import BookViewer from "@/components/BookViewer";
import ShareEngagementPanel from "@/components/ShareEngagementPanel";
import { SpinnerIcon, AlertCircleIcon } from "@/components/Icons";
import { markBookAsRead } from "@/lib/readBooks";
import { shelfPathFromReferrer } from "@/lib/shelfReferrer";
import { clothPaletteFor } from "@/lib/shelf3d/palette";
import type { PageData, BookWithPages, ShareNavigation, ShelfLink } from "@/types";
import { readApiResponse } from "@/lib/clientApi";

// Areas that scroll on their own: wheel, swipe and arrow keys there never
// flip to another book.
const OWN_SCROLL_AREAS =
  ".share-engagement-panel, .mobile-book-page__caption, .picture-book-sheet__body";
// Controls where arrow / page keys already do something.
const KEY_OWNING_CONTROLS =
  "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='slider'], " +
  "[role='spinbutton'], [role='listbox'], [role='combobox'], [role='menu'], [role='menubar'], " +
  "[role='tablist'], [role='radiogroup'], [role='tree'], [role='grid']";

/**
 * True when the page itself scrolls (phones, and very short windows). There a
 * vertical swipe or wheel means "scroll", so it must not flip to another book.
 * The desktop reader is locked to one screen and never scrolls.
 */
function pageScrolls(): boolean {
  const root = document.scrollingElement ?? document.documentElement;
  return root.scrollHeight > root.clientHeight + 1;
}

export default function ShareBookView() {
  const t = useTranslations("share");
  const tCommon = useTranslations("common");
  const params = useParams();
  const router = useRouter();
  const uuid = params.uuid as string;
  const [book, setBook] = useState<BookWithPages | null>(null);
  const [navigation, setNavigation] = useState<ShareNavigation | null>(null);
  const [shelf, setShelf] = useState<ShelfLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // The shelf page this visitor opened the book from, if any: the way back for
  // everyone the API does not name the shelf to (see shelfReferrer.ts). Read
  // once — moving to the next book on the shelf is a client-side navigation and
  // keeps the document's referrer.
  const [shelfPathBack, setShelfPathBack] = useState<string | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const navigatingRef = useRef(false);

  useEffect(() => {
    setShelfPathBack(shelfPathFromReferrer(document.referrer, window.location.origin));
  }, []);

  useEffect(() => {
    async function fetchBook() {
      setLoading(true);
      setError(null);
      setBook(null);
      setNavigation(null);
      setShelf(null);
      try {
        const res = await fetch(`/api/share/${uuid}`);
        const json = await readApiResponse(res);
        if (!json.success) {
          setError(json.error || t("fetchError"));
        } else {
          setBook(json.data.book);
          setNavigation(json.data.navigation ?? null);
          setShelf(json.data.shelf ?? null);
        }
      } catch {
        setError(tCommon("errors.network"));
      } finally {
        setLoading(false);
        navigatingRef.current = false;
      }
    }
    fetchBook();
  }, [uuid, t, tCommon]);

  useEffect(() => {
    if (book) {
      markBookAsRead(book.id);
    }
  }, [book]);

  const navigateVertical = useCallback(
    (direction: "next" | "previous") => {
      const target =
        direction === "next" ? navigation?.next : navigation?.previous;
      if (!target || navigatingRef.current) return;

      navigatingRef.current = true;
      router.push(`/share/${target.uuid}`);
    },
    [navigation, router]
  );

  // A layout effect, so the listener moves to the loaded book's neighbours in
  // the same commit that shows the book. As a passive effect it ran a moment
  // later, and a key pressed in between did nothing (a test that pressed ↓
  // right after the book appeared failed under CPU load).
  useLayoutEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      // Only the page itself flips books. Arrow keys inside the areas that
      // scroll on their own, a dialog, or a control that uses them (a text
      // field, a slider…) keep their own meaning (UX-11). Buttons and links
      // have none, so focus left on one must not switch the keys off.
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(`${KEY_OWNING_CONTROLS}, ${OWN_SCROLL_AREAS}`)
      ) {
        return;
      }

      // Where the page scrolls, these keys scroll it (like Space and End).
      if (pageScrolls()) {
        return;
      }

      if (event.key === "ArrowDown" || event.key === "PageDown") {
        event.preventDefault();
        navigateVertical("next");
      } else if (event.key === "ArrowUp" || event.key === "PageUp") {
        event.preventDefault();
        navigateVertical("previous");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigateVertical]);

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest(OWN_SCROLL_AREAS)) return;
    if (pageScrolls()) return;
    if (Math.abs(event.deltaY) < 70) return;
    navigateVertical(event.deltaY > 0 ? "next" : "previous");
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest(OWN_SCROLL_AREAS)) return;
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest(OWN_SCROLL_AREAS)) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || pageScrolls()) return;

    const touch = event.changedTouches[0];
    const deltaY = touch.clientY - start.y;
    const deltaX = touch.clientX - start.x;
    if (Math.abs(deltaY) < 76 || Math.abs(deltaY) < Math.abs(deltaX) * 1.25) {
      return;
    }

    navigateVertical(deltaY < 0 ? "next" : "previous");
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-4 py-24">
        <SpinnerIcon className="w-10 h-10 text-accent animate-spin-slow" />
        <p className="text-ink-3 text-base font-bold">{t("loading")}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-accent-soft">
          <AlertCircleIcon className="w-8 h-8 text-accent-deep" />
        </div>
        <p className="text-ink text-xl font-bold">{error}</p>
        <p className="text-ink-3 text-sm max-w-sm">{t("errorHint")}</p>
        {shelfPathBack && (
          <a href={shelfPathBack} className="btn-primary mt-2">
            {t("hero.shelfBackLink")}
          </a>
        )}
        <a href="/" className="btn-secondary mt-2" aria-label={t("errorHomeAria")}>
          {t("errorHomeLink")}
        </a>
      </div>
    );
  }

  if (!book) return null;

  const pages: PageData[] = book.pages.map((p) => ({
    id: p.id,
    pageIndex: p.pageIndex,
    text: p.text,
    imagePath: p.imagePath,
    imageStatus: p.imageStatus as PageData["imageStatus"],
    imageUploaded: p.imageUploaded,
  }));
  const previousBook = navigation?.previous ?? null;
  const nextBook = navigation?.next ?? null;
  const showSingleNavigation = Boolean(
    previousBook &&
      nextBook &&
      previousBook.uuid === nextBook.uuid
  );

  return (
    <div
      className="share-reader-shell"
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <header className="share-hero">
        <a href="/" className="share-hero__brand" aria-label={t("hero.brandAria")}>
          <span aria-hidden className="share-hero__brand-mark">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
            </svg>
          </span>
          {t("hero.brand")}
        </a>
        {!shelf && shelfPathBack && (
          <p className="shelf-return shelf-return--back">
            <a href={shelfPathBack} className="shelf-return__link">
              <span aria-hidden="true">←</span> {t("hero.shelfBackLink")}
            </a>
          </p>
        )}
        <h1 className="share-hero__title app-display">
          {book.authorName
            ? t("hero.titleWithAuthor", { authorName: book.authorName })
            : t("hero.title")}
        </h1>
        <p className="share-hero__lead">{t("hero.lead")}</p>
        {navigation?.position && navigation.position.total > 1 && (
          <p className="share-hero__position">
            {t("hero.position", {
              current: navigation.position.current,
              total: navigation.position.total,
            })}
          </p>
        )}
        {shelf && (
          <p className="shelf-return">
            <a href={`/shelf/${shelf.shareUuid}`} className="shelf-return__link">
              {t("hero.shelfLink", { name: shelf.name })}
            </a>
          </p>
        )}
      </header>
      <div className="share-reader-layout">
        <div className="share-reader-book">
          <BookViewer
            title={book.title}
            pages={pages}
            profile={book.profile}
            showShareButton={false}
            authorName={book.authorName}
            coverImagePath={book.coverImagePath}
            cloth={clothPaletteFor(book.id)}
          />
        </div>
        <ShareEngagementPanel shareUuid={uuid} />
      </div>
      {(navigation?.previous || navigation?.next) && (
        <div className="share-swipe-navigation" aria-label={t("navigation.regionAria")}>
          {showSingleNavigation ? (
            <>
              <span>{t("navigation.swipeHint")}</span>
              <button type="button" onClick={() => navigateVertical("next")}>
                {t("navigation.nextLabel", {
                  title: nextBook?.title ?? t("navigation.nextFallback"),
                })}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigateVertical("next")}
                disabled={!nextBook}
              >
                {t("navigation.nextLabel", {
                  title: nextBook?.title ?? t("navigation.nextFallback"),
                })}
              </button>
              <span>{t("navigation.swipeHint")}</span>
              <button
                type="button"
                onClick={() => navigateVertical("previous")}
                disabled={!previousBook}
              >
                {t("navigation.previousLabel", {
                  title: previousBook?.title ?? t("navigation.previousFallback"),
                })}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
