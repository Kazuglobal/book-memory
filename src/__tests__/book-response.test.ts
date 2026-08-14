import { describe, expect, it } from "vitest";

import { resolveCoverImagePath, toBookResponse } from "@/lib/bookResponse";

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

  it("falls back to legacy imagePath when imageStorageKey is absent", () => {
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

    expect(response.pages[0].imagePath).toBe("/books/book_1/page-00.png");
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

  it("falls back to the legacy imagePath when page 0 has no storage key", () => {
    expect(
      resolveCoverImagePath(
        { id: "book_1", coverStorageKey: null },
        { imagePath: "/books/book_1/page-00.png", imageStorageKey: null }
      )
    ).toBe("/books/book_1/page-00.png");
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
