"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import BookViewer from "@/components/BookViewer";
import ShareEngagementPanel from "@/components/ShareEngagementPanel";
import ShareOnboarding from "@/components/ShareOnboarding";
import { SpinnerIcon, AlertCircleIcon } from "@/components/Icons";
import { markBookAsRead } from "@/lib/readBooks";
import type { PageData, BookWithPages, ShareNavigation } from "@/types";

export default function ShareBookView() {
  const params = useParams();
  const router = useRouter();
  const uuid = params.uuid as string;
  const [book, setBook] = useState<BookWithPages | null>(null);
  const [navigation, setNavigation] = useState<ShareNavigation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const navigatingRef = useRef(false);

  useEffect(() => {
    async function fetchBook() {
      setLoading(true);
      setError(null);
      setBook(null);
      setNavigation(null);
      try {
        const res = await fetch(`/api/share/${uuid}`);
        const json = await res.json();
        if (!json.success) {
          setError(json.error || "絵本の取得に失敗しました");
        } else {
          setBook(json.data.book);
          setNavigation(json.data.navigation ?? null);
        }
      } catch {
        setError("通信エラーが発生しました");
      } finally {
        setLoading(false);
        navigatingRef.current = false;
      }
    }
    fetchBook();
  }, [uuid]);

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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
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
    if (Math.abs(event.deltaY) < 70) return;
    navigateVertical(event.deltaY > 0 ? "next" : "previous");
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;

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
        <p className="text-ink-3 text-base font-bold">絵本を開いています...</p>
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
        <p className="text-ink-3 text-sm max-w-sm">
          リンクが非公開になったか、URLが間違っている可能性があります。送ってくれた人に確認してみてください。
        </p>
        <a href="/" className="btn-secondary mt-2" aria-label="トップページへ">
          おもいでえほんのトップへ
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
      className="share-reader-shell py-4"
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <header className="share-hero">
        <a href="/" className="share-hero__brand" aria-label="おもいでえほんのトップへ">
          <span aria-hidden className="share-hero__brand-mark">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
            </svg>
          </span>
          おもいでえほん
        </a>
        <h1 className="share-hero__title app-display">
          {book.authorName
            ? `${book.authorName}さんのおもいでが、一冊の絵本になりました`
            : "おもいでが、一冊の絵本になりました"}
        </h1>
        <p className="share-hero__lead">
          インタビューに答えるだけで思い出が絵本になるサービスです。表紙をめくって、ゆっくり読んでみてください。
        </p>
        {navigation?.position && navigation.position.total > 1 && (
          <p className="share-hero__position">
            本棚の{navigation.position.current}冊目 / 全{navigation.position.total}冊
          </p>
        )}
      </header>
      <div className="share-reader-layout">
        <BookViewer
          title={book.title}
          pages={pages}
          showShareButton={false}
        />
        <ShareEngagementPanel shareUuid={uuid} />
      </div>
      {(navigation?.previous || navigation?.next) && (
        <div className="share-swipe-navigation" aria-label="本棚内の絵本移動">
          {showSingleNavigation ? (
            <>
              <span>上スワイプで次へ</span>
              <button type="button" onClick={() => navigateVertical("next")}>
                次の絵本: {nextBook?.title ?? "次の絵本"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigateVertical("next")}
                disabled={!nextBook}
              >
                次の絵本: {nextBook?.title ?? "次の絵本"}
              </button>
              <span>上スワイプで次へ</span>
              <button
                type="button"
                onClick={() => navigateVertical("previous")}
                disabled={!previousBook}
              >
                前の絵本: {previousBook?.title ?? "前の絵本"}
              </button>
            </>
          )}
        </div>
      )}
      <ShareOnboarding />
    </div>
  );
}
