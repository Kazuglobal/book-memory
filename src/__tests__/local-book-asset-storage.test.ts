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

  it("deletes quarantined preview bytes as well as current preview bytes", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);
    const key = "interviews/interview_1/previews/preview_1.png";
    for (const root of ["storage", "storage/legacy-public"]) {
      const file = path.join(appRoot, root, key);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, "synthetic-preview");
    }
    await storage.deleteInterviewPreviewImage(key);
    for (const root of ["storage", "storage/legacy-public"]) {
      await expect(fs.access(path.join(appRoot, root, key))).rejects.toThrow();
    }
  });

  it("saves bytes outside public/ and returns a stable storageKey", async () => {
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
      fs.readFile(path.join(appRoot, "storage", result.storageKey))
    ).resolves.toEqual(Buffer.from("png-bytes"));
    await expect(
      fs.access(path.join(appRoot, "public", result.storageKey))
    ).rejects.toThrow();
  });

  it("reads back saved page images", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });

    const image = await storage.readPageImage("books/book_1/pages/page_1.png");

    expect(image?.contentType).toBe("image/png");
    expect(Buffer.from(image?.bytes ?? [])).toEqual(Buffer.from("png-bytes"));
  });

  it("falls back to quarantined legacy files outside public/", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    const legacyPath = path.join(appRoot, "storage", "legacy-public", "books", "book_1", "pages", "page_1.png");
    await fs.mkdir(path.dirname(legacyPath), { recursive: true });
    await fs.writeFile(legacyPath, Buffer.from("legacy-bytes"));

    const image = await storage.readPageImage("books/book_1/pages/page_1.png");

    expect(Buffer.from(image?.bytes ?? [])).toEqual(Buffer.from("legacy-bytes"));
  });

  it("checks that a picture exists in the new or the quarantined legacy location", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });
    const legacyPath = path.join(appRoot, "storage", "legacy-public", "books", "book_1", "pages", "page_2.png");
    await fs.mkdir(path.dirname(legacyPath), { recursive: true });
    await fs.writeFile(legacyPath, Buffer.from("legacy-bytes"));

    await expect(storage.hasPageImage("books/book_1/pages/page_1.png")).resolves.toBe(true);
    await expect(storage.hasPageImage("books/book_1/pages/page_2.png")).resolves.toBe(true);
    await expect(storage.hasPageImage("books/book_1/pages/page_3.png")).resolves.toBe(false);
    await expect(storage.hasPageImage("../../etc/passwd")).resolves.toBe(false);
    // A directory with the key's name is not a picture.
    await fs.mkdir(path.join(appRoot, "storage", "books", "book_1", "pages", "page_4.png"), { recursive: true });
    await expect(storage.hasPageImage("books/book_1/pages/page_4.png")).resolves.toBe(false);
  });

  it("returns null for missing images and malformed keys", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await expect(
      storage.readPageImage("books/book_1/pages/page_1.png")
    ).resolves.toBeNull();
    await expect(storage.readPageImage("../../etc/passwd")).resolves.toBeNull();
    await expect(
      storage.readPageImage("books/../pages/page_1.png")
    ).resolves.toBeNull();
  });

  it("deletes book assets in both new and legacy locations idempotently", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(appRoot);

    await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });
    const legacyPath = path.join(appRoot, "storage", "legacy-public", "books", "book_1", "pages", "page_0.png");
    await fs.mkdir(path.dirname(legacyPath), { recursive: true });
    await fs.writeFile(legacyPath, Buffer.from("legacy-bytes"));

    await expect(storage.deleteBookAssets("book_1")).resolves.toBeUndefined();
    await expect(storage.deleteBookAssets("book_1")).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(appRoot, "storage", "books", "book_1"))
    ).rejects.toThrow();
    await expect(
      fs.access(path.join(appRoot, "storage", "legacy-public", "books", "book_1"))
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
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("selects the local driver without signed URL support", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "local");

    const { getBookAssetStorage, supportsSignedReadUrls } = await import("@/lib/storage");
    const storage = getBookAssetStorage();

    expect(typeof storage.readPageImage).toBe("function");
    expect(supportsSignedReadUrls()).toBe(false);
  });

  it("selects the remote driver without signed URL support", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "remote");
    vi.stubEnv("BOOK_STORAGE_BASE_URL", "https://assets.example.com");
    vi.stubEnv("BOOK_STORAGE_WRITE_TOKEN", "token");

    const { getBookAssetStorage, supportsSignedReadUrls } = await import("@/lib/storage");

    expect(typeof getBookAssetStorage().savePageImage).toBe("function");
    expect(supportsSignedReadUrls()).toBe(false);
  });

  it("rejects the removed supabase driver", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "supabase");

    const { getBookAssetStorage } = await import("@/lib/storage");

    expect(() => getBookAssetStorage()).toThrow(
      "Unsupported BOOK_STORAGE_DRIVER: supabase"
    );
  });

  it("evaluates BOOK_STORAGE_DRIVER when requested", async () => {
    const { getBookAssetStorage } = await import("@/lib/storage");

    vi.stubEnv("BOOK_STORAGE_DRIVER", "local");
    expect(() => getBookAssetStorage()).not.toThrow();

    vi.stubEnv("BOOK_STORAGE_DRIVER", "unsupported");
    expect(() => getBookAssetStorage()).toThrow("Unsupported BOOK_STORAGE_DRIVER: unsupported");
  });
});
