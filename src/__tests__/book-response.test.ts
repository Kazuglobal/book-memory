import { describe, expect, it } from "vitest";

import { resolveCoverImagePath, toBookResponse, toPageResponse } from "@/lib/bookResponse";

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
    imagePath: "/books/book_1/page-00.png",
    imageStorageKey: "books/book_1/pages/page_1.png",
  };

  it("prefers the dedicated cover route when coverStorageKey is set", () => {
    expect(
      resolveCoverImagePath(
        { id: "book_1", coverStorageKey: "books/book_1/cover.png" },
        firstPage
      )
    ).toBe("/api/books/book_1/cover");
  });

  it("falls back to the page-0 image when there is no dedicated cover", () => {
    expect(resolveCoverImagePath({ id: "book_1", coverStorageKey: null }, firstPage)).toBe(
      "/api/books/book_1/pages/page_1/image"
    );
  });

  it("conceals the legacy imagePath when page 0 has no storage key", () => {
    expect(
      resolveCoverImagePath(
        { id: "book_1", coverStorageKey: null },
        { imagePath: "/books/book_1/page-00.png", imageStorageKey: null }
      )
    ).toBeNull();
  });

  it("ignores a malformed coverStorageKey and falls back to page 0", () => {
    expect(
      resolveCoverImagePath({ id: "book_1", coverStorageKey: "../../etc/passwd" }, firstPage)
    ).toBe("/api/books/book_1/pages/page_1/image");
  });

  it("returns null when neither a cover nor a first page exists", () => {
    expect(resolveCoverImagePath({ id: "book_1", coverStorageKey: null }, null)).toBeNull();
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
