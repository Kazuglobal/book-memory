import { describe, expect, it } from "vitest";

import {
  COVER_FALLBACK_PAGE_QUERY,
  pickCoverFallbackPage,
  resolveCoverImagePath,
  toBookResponse,
  toPageResponse,
} from "@/lib/bookResponse";

describe("toBookResponse", () => {
  it("prefers imageStorageKey-backed URLs over legacy imagePath", () => {
    const book = {
      id: "book_1",
      title: "思い出",
      illustrationStyle: "storybook",
      status: "completed",
      createdAt: new Date("2026-04-21T00:00:00.000Z"),
      pages: [
        {
          id: "page_1",
          pageIndex: 0,
          text: "表紙",
          imagePath: "/legacy/books/book_1/page-00.png",
          imageStorageKey: "books/book_1/pages/page_1.png",
          imageStatus: "completed",
        },
      ],
    };

    const response = toBookResponse(book);

    expect(response.pages[0].imagePath).toBe(
      "/api/books/book_1/pages/page_1/image"
    );
  });

  it("conceals legacy imagePath when imageStorageKey is absent", () => {
    const book = {
      id: "book_1",
      title: "思い出",
      illustrationStyle: "storybook",
      status: "completed",
      createdAt: new Date("2026-04-21T00:00:00.000Z"),
      pages: [
        {
          id: "page_1",
          pageIndex: 0,
          text: "表紙",
          imagePath: "/books/book_1/page-00.png",
          imageStorageKey: null,
          imageStatus: "completed",
        },
      ],
    };

    const response = toBookResponse(book);

    expect(response.pages[0].imagePath).toBeNull();
  });
});

describe("resolveCoverImagePath", () => {
  const firstPage = {
    imageStorageKey: "books/book_1/pages/page_1.png",
    imageStatus: "completed",
  };
  const noCover = { id: "book_1", coverStorageKey: null };

  it("prefers the dedicated cover route when coverStorageKey is set", () => {
    expect(
      resolveCoverImagePath(
        { id: "book_1", coverStorageKey: "books/book_1/cover.png" },
        firstPage
      )
    ).toBe("/api/books/book_1/cover");
  });

  // The page route serves the page's current picture, so a book without a
  // dedicated cover must go through the cover route (page 1's AI picture).
  it("serves the fallback through the cover route, not the page route", () => {
    expect(resolveCoverImagePath(noCover, firstPage)).toBe("/api/books/book_1/cover");
  });

  it("keeps the cover route when page 1 was swapped for the owner's photo", () => {
    expect(
      resolveCoverImagePath(noCover, {
        imageStorageKey: "books/book_1/uploads/pages/page_1.upload01.png",
        imageStatus: "completed",
      })
    ).toBe("/api/books/book_1/cover");
  });

  it("has no cover when page 1 never got an AI picture, even with a photo on it", () => {
    expect(
      resolveCoverImagePath(noCover, {
        imageStorageKey: "books/book_1/uploads/pages/page_1.upload01.png",
        imageStatus: "failed",
      })
    ).toBeNull();
  });

  it("has no cover when page 0 has no storage key (legacy record)", () => {
    expect(
      resolveCoverImagePath(noCover, { imageStorageKey: null, imageStatus: "completed" })
    ).toBeNull();
  });

  it("ignores a malformed coverStorageKey and falls back to page 0", () => {
    expect(
      resolveCoverImagePath({ id: "book_1", coverStorageKey: "../../etc/passwd" }, firstPage)
    ).toBe("/api/books/book_1/cover");
  });

  it("returns null when neither a cover nor a first page exists", () => {
    expect(resolveCoverImagePath(noCover, null)).toBeNull();
  });
});

// 表紙の代わりの絵は「AI の絵が付いた最初のページ」。1ページ目の生成に失敗した本でも、
// 2ページ目以降の AI の絵が表紙になる（準備中のまま残さない）。
describe("pickCoverFallbackPage", () => {
  const page = (id: string, imageStatus: string, imageStorageKey: string | null) => ({
    id,
    imageStatus,
    imageStorageKey,
  });

  it("skips pages whose picture failed and takes the first AI picture", () => {
    const pages = [
      page("p1", "failed", null),
      page("p2", "completed", "books/book_1/pages/p2.png"),
      page("p3", "completed", "books/book_1/pages/p3.png"),
    ];
    expect(pickCoverFallbackPage(pages)?.id).toBe("p2");
  });

  it("returns null when no page has an AI picture", () => {
    expect(pickCoverFallbackPage([page("p1", "failed", null), page("p2", "pending", null)])).toBeNull();
    expect(pickCoverFallbackPage([])).toBeNull();
  });

  it("asks the database for the same page: first completed picture, lowest page first", () => {
    expect(COVER_FALLBACK_PAGE_QUERY.where).toEqual({
      imageStatus: "completed",
      imageStorageKey: { not: null },
    });
    expect(COVER_FALLBACK_PAGE_QUERY.orderBy).toEqual({ pageIndex: "asc" });
    expect(COVER_FALLBACK_PAGE_QUERY.take).toBe(1);
  });
});

describe("toPageResponse: the owner's own photo", () => {
  const page = (imageStorageKey: string | null) => ({
    id: "page_1",
    pageIndex: 0,
    text: "本文",
    imagePath: null,
    imageStorageKey,
    imageStatus: "completed",
  });

  // 共有ページと本棚の「よむ」はこの応答で読む。写真かどうかが届かないと、
  // 写真も生成した絵と同じく枠いっぱいに切り抜かれ、顔が見切れる。
  it("says the picture is the owner's photo", () => {
    expect(
      toPageResponse(page("books/book_1/uploads/pages/page_1.0123456789abcdef0123456789abcdef.png"))
        .imageUploaded
    ).toBe(true);
  });

  it("says a generated picture is not a photo", () => {
    expect(toPageResponse(page("books/book_1/pages/page_1.png")).imageUploaded).toBe(false);
    expect(toPageResponse(page(null)).imageUploaded).toBe(false);
  });
});
