import { describe, expect, it } from "vitest";

import {
  buildPageImageStorageKey,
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
