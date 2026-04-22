import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

describe("LocalBookAssetStorage", () => {
  let originalCwd: string;
  let tempDir: string;

  beforeEach(async () => {
    originalCwd = process.cwd();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "book-asset-storage-"));
    process.chdir(tempDir);
    await fs.mkdir(path.join(tempDir, "public"), { recursive: true });
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("stores bytes and returns a stable storageKey", async () => {
    const { LocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = new LocalBookAssetStorage();
    const bytes = Uint8Array.from([137, 80, 78, 71]);

    const storageKey = await storage.savePageImageBytes({
      bookId: "book-123",
      pageId: "page-01",
      bytes,
    });

    expect(storageKey).toBe("books/book-123/pages/page-01.png");
    await expect(
      fs.readFile(path.join(tempDir, "public", storageKey))
    ).resolves.toEqual(Buffer.from(bytes));
  });

  it("resolvePageImageUrl returns a public URL from storageKey", async () => {
    const { LocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = new LocalBookAssetStorage();

    expect(
      storage.resolvePageImageUrl("books/book-123/pages/page-01.png")
    ).toBe("/books/book-123/pages/page-01.png");
  });

  it("deleteBookAssets is idempotent", async () => {
    const { LocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = new LocalBookAssetStorage();

    await storage.savePageImageBytes({
      bookId: "book-123",
      pageId: "page-01",
      bytes: Uint8Array.from([1, 2, 3]),
    });

    await expect(storage.deleteBookAssets("book-123")).resolves.toBeUndefined();
    await expect(storage.deleteBookAssets("book-123")).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(tempDir, "public", "books", "book-123"))
    ).rejects.toThrow();
  });
});

describe("book asset storage selector", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("selects the local driver", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "local");

    const { getBookAssetStorage } = await import("@/lib/storage");
    const storage = getBookAssetStorage();

    expect(storage.constructor.name).toBe("LocalBookAssetStorage");
  });

  it("throws for unsupported BOOK_STORAGE_DRIVER", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "s3");

    await expect(import("@/lib/storage")).rejects.toThrow(
      "Unsupported BOOK_STORAGE_DRIVER: s3"
    );
  });
});
