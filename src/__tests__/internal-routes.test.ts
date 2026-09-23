import { describe, expect, it } from "vitest";
import { isInternalOnlyPath } from "@/lib/internalRoutes";

describe("isInternalOnlyPath (review 2026-09-02, A-1)", () => {
  it.each([
    "https://example.com/api/internal/book-generation",
    "https://example.com/api/internal",
    "https://example.com/API/Internal/book-generation",
    "https://example.com//api//internal/book-generation",
    "https://example.com/api/%69nternal/book-generation",
    "https://example.com/api/internal/book-generation?x=1",
  ])("blocks %s", (url) => {
    expect(isInternalOnlyPath(url)).toBe(true);
  });

  it.each([
    "https://example.com/",
    "https://example.com/api/cron/refund-sweep",
    "https://example.com/api/books/abc/status",
    "https://example.com/api/internalize",
    "https://example.com/shelf/api/internal",
  ])("allows %s", (url) => {
    expect(isInternalOnlyPath(url)).toBe(false);
  });
});
