import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCoverFallbackCandidates, resolveCoverImagePath } from "@/lib/bookCover";

const readPageImage = vi.hoisted(() => vi.fn());
vi.mock("@/lib/storage", () => ({ bookAssetStorage: { readPageImage } }));

const book = { id: "book_1", coverStorageKey: null };
const generated = {
  id: "page_1",
  imageStorageKey: "books/book_1/pages/page_1.png",
  imageStatus: "completed",
};
const uploaded = {
  ...generated,
  imageStorageKey: "books/book_1/uploads/pages/page_1.0123456789abcdef.png",
};

describe("resolveCoverImagePath", () => {
  beforeEach(() => readPageImage.mockReset());

  it("uses the dedicated cover route without reading a page", async () => {
    await expect(resolveCoverImagePath({ ...book, coverStorageKey: "books/book_1/cover.png" }, [uploaded]))
      .resolves.toBe("/api/books/book_1/cover");
    expect(readPageImage).not.toHaveBeenCalled();
  });

  it("uses the cover route when a generated page key is recorded", async () => {
    await expect(resolveCoverImagePath({ ...book, coverStorageKey: "invalid" }, [generated]))
      .resolves.toBe("/api/books/book_1/cover");
    expect(readPageImage).not.toHaveBeenCalled();
  });

  it("keeps the cover after upload when the original AI image exists", async () => {
    readPageImage.mockResolvedValue({ bytes: new Uint8Array([1]), contentType: "image/png" });
    await expect(resolveCoverImagePath(book, [uploaded])).resolves.toBe("/api/books/book_1/cover");
    expect(readPageImage).toHaveBeenCalledWith(generated.imageStorageKey);
  });

  it("keeps the cover blank when a legacy page gets a photo but has no original in storage", async () => {
    readPageImage.mockResolvedValue(null);
    await expect(resolveCoverImagePath(book, [{ ...generated, imageStorageKey: null }])).resolves.toBeNull();
    expect(readPageImage).not.toHaveBeenCalled();
    await expect(resolveCoverImagePath(book, [uploaded])).resolves.toBeNull();
    expect(readPageImage).toHaveBeenCalledWith(generated.imageStorageKey);
  });

  it("uses the cover route when a later page has a generated key", async () => {
    const secondPage = { ...generated, id: "page_2", imageStorageKey: "books/book_1/pages/page_2.png" };
    await expect(resolveCoverImagePath(book, [uploaded, secondPage])).resolves.toBe("/api/books/book_1/cover");
    expect(readPageImage).not.toHaveBeenCalled();
  });
});

describe("getCoverFallbackCandidates", () => {
  it("ignores failed pages and keys that do not belong to the selected page", () => {
    expect(getCoverFallbackCandidates(book.id, [
      { ...uploaded, imageStatus: "failed" },
      { ...generated, id: "wrong_page" },
      uploaded,
    ])).toEqual([{ key: generated.imageStorageKey, hasGeneratedKey: false }]);
  });
});
