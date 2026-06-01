import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("localBookAssetStorage", () => {
  let appRoot: string;

  beforeEach(async () => {
    appRoot = await fs.mkdtemp(path.join(os.tmpdir(), "ehon-storage-"));
    await fs.mkdir(path.join(appRoot, "public"), { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(appRoot, { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("saves bytes and returns a stable storageKey", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    const result = await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });

    expect(result.storageKey).toBe("books/book_1/pages/page_1.png");
    await expect(
      fs.readFile(path.join(appRoot, "public", result.storageKey))
    ).resolves.toEqual(Buffer.from("png-bytes"));
  });

  it("resolves a public URL from storageKey", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    expect(storage.resolvePageImageUrl("books/book_1/pages/page_1.png")).toBe(
      "/books/book_1/pages/page_1.png"
    );
  });

  it("deletes book assets idempotently", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });

    await expect(storage.deleteBookAssets("book_1")).resolves.toBeUndefined();
    await expect(storage.deleteBookAssets("book_1")).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(appRoot, "public", "books", "book_1"))
    ).rejects.toThrow();
  });

  it("rejects bookId traversal during save", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await expect(
      storage.savePageImage({
        bookId: "../escape",
        pageId: "page_1",
        bytes: Buffer.from("png-bytes"),
        contentType: "image/png",
      })
    ).rejects.toThrow("Invalid bookId: ../escape");
  });

  it("rejects pageId traversal during save", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await expect(
      storage.savePageImage({
        bookId: "book_1",
        pageId: "nested/page",
        bytes: Buffer.from("png-bytes"),
        contentType: "image/png",
      })
    ).rejects.toThrow("Invalid pageId: nested/page");
  });

  it("rejects unsupported contentType", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await expect(
      storage.savePageImage({
        bookId: "book_1",
        pageId: "page_1",
        bytes: Buffer.from("jpeg-bytes"),
        contentType: "image/jpeg" as "image/png",
      })
    ).rejects.toThrow("Unsupported contentType: image/jpeg");
  });

  it("rejects traversal during delete", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await expect(storage.deleteBookAssets("..\\escape")).rejects.toThrow(
      "Invalid bookId: ..\\escape"
    );
  });

  it("rejects empty bookId during delete", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await expect(storage.deleteBookAssets("")).rejects.toThrow("Invalid bookId: ");
  });

  it("rejects dot-only bookId during delete", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await expect(storage.deleteBookAssets(".")).rejects.toThrow("Invalid bookId: .");
  });
});

describe("bookAssetStorage selector", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("selects the local driver", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "local");

    const { getBookAssetStorage } = await import("@/lib/storage");
    const storage = getBookAssetStorage();

    expect(storage.resolvePageImageUrl("books/book_1/pages/page_1.png")).toBe(
      "/books/book_1/pages/page_1.png"
    );
  });

  it("selects the remote driver", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "remote");
    vi.stubEnv("BOOK_STORAGE_BASE_URL", "https://assets.example.com");
    vi.stubEnv("BOOK_STORAGE_WRITE_TOKEN", "token");

    const { getBookAssetStorage } = await import("@/lib/storage");

    expect(getBookAssetStorage().resolvePageImageUrl("books/book_1/pages/page_1.png")).toBe(
      "https://assets.example.com/books/book_1/pages/page_1.png"
    );
  });

  it("evaluates BOOK_STORAGE_DRIVER when requested", async () => {
    const { getBookAssetStorage } = await import("@/lib/storage");

    vi.stubEnv("BOOK_STORAGE_DRIVER", "local");
    expect(getBookAssetStorage().resolvePageImageUrl("books/book_1/pages/page_1.png")).toBe(
      "/books/book_1/pages/page_1.png"
    );

    vi.stubEnv("BOOK_STORAGE_DRIVER", "unsupported");
    expect(() => getBookAssetStorage()).toThrow("Unsupported BOOK_STORAGE_DRIVER: unsupported");
  });
});
