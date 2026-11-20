import { describe, expect, it } from "vitest";

import {
  buildCoverImageStorageKey,
  buildPageImageStorageKey,
  isSupportedAssetStorageKey,
  parseCoverImageStorageKey,
  parsePageImageStorageKey,
} from "@/lib/storage/storageKey";

describe("storageKey", () => {
  it("builds page image keys from bookId and pageId", () => {
    expect(buildPageImageStorageKey("book_1", "page_1")).toBe(
      "books/book_1/pages/page_1.png"
    );
  });

  it("rejects unsafe segments when building keys", () => {
    expect(() => buildPageImageStorageKey("../escape", "page_1")).toThrow(
      "Invalid bookId: ../escape"
    );
    expect(() => buildPageImageStorageKey("book_1", "a/b")).toThrow(
      "Invalid pageId: a/b"
    );
  });

  it("parses valid page image keys", () => {
    expect(parsePageImageStorageKey("books/book_1/pages/page_1.png")).toEqual({
      bookId: "book_1",
      pageId: "page_1",
      source: "generated",
    });
  });

  it("returns null for malformed keys", () => {
    expect(parsePageImageStorageKey("books/book_1/page_1.png")).toBeNull();
    expect(parsePageImageStorageKey("books/../pages/page_1.png")).toBeNull();
    expect(parsePageImageStorageKey("books/book_1/pages/page_1.jpg")).toBeNull();
    expect(parsePageImageStorageKey("books/book_1/pages/sub/page_1.png")).toBeNull();
    expect(parsePageImageStorageKey("")).toBeNull();
  });
});

describe("storageKey: dedicated cover", () => {
  it("builds cover keys from bookId alone", () => {
    expect(buildCoverImageStorageKey("book_1")).toBe("books/book_1/cover.png");
  });

  it("rejects unsafe segments when building cover keys", () => {
    expect(() => buildCoverImageStorageKey("../escape")).toThrow(
      "Invalid bookId: ../escape"
    );
    expect(() => buildCoverImageStorageKey("")).toThrow("Invalid bookId: ");
  });

  it("parses valid cover keys", () => {
    expect(parseCoverImageStorageKey("books/book_1/cover.png")).toEqual({
      bookId: "book_1",
      source: "generated",
    });
  });

  it("returns null for malformed cover keys", () => {
    // 本文ページのキーは表紙として解釈しない（逆も同じ）
    expect(parseCoverImageStorageKey("books/book_1/pages/page_1.png")).toBeNull();
    expect(parsePageImageStorageKey("books/book_1/cover.png")).toBeNull();
    expect(parseCoverImageStorageKey("books/../cover.png")).toBeNull();
    expect(parseCoverImageStorageKey("books/book_1/cover.jpg")).toBeNull();
    expect(parseCoverImageStorageKey("books/book_1/sub/cover.png")).toBeNull();
    expect(parseCoverImageStorageKey("")).toBeNull();
  });

  it("accepts both page and cover keys as readable assets", () => {
    expect(isSupportedAssetStorageKey("books/book_1/pages/page_1.png")).toBe(true);
    expect(isSupportedAssetStorageKey("books/book_1/cover.png")).toBe(true);
    expect(isSupportedAssetStorageKey("../../etc/passwd")).toBe(false);
    expect(isSupportedAssetStorageKey("books/book_1/cover.png/../x")).toBe(false);
  });
});
