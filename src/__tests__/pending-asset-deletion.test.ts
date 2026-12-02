import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  findMany: vi.fn(),
  deleteMany: vi.fn(),
  updateMany: vi.fn(),
  bookFindUnique: vi.fn(),
  pageFindUnique: vi.fn(),
  deleteUploadedImage: vi.fn(),
  deleteBookAssets: vi.fn(),
  runGenerationWatchdog: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    pendingAssetDeletion: {
      upsert: mocks.upsert,
      findMany: mocks.findMany,
      deleteMany: mocks.deleteMany,
      updateMany: mocks.updateMany,
    },
    book: {
      findUnique: mocks.bookFindUnique,
    },
    page: {
      findUnique: mocks.pageFindUnique,
    },
  },
}));

vi.mock("@/lib/storage", () => ({
  bookAssetStorage: {
    deleteUploadedImage: mocks.deleteUploadedImage,
    deleteBookAssets: mocks.deleteBookAssets,
  },
}));

vi.mock("@/lib/generationWatchdog", () => ({
  runGenerationWatchdog: mocks.runGenerationWatchdog,
}));

const BOOK_ID = "clxbookidvalidabcde12345";
const PAGE_ID = "clxpageidvalidabcde12345";
const UPLOADED_PAGE_KEY = `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.0123456789abcdef0123456789abcdef.png`;
const UPLOADED_COVER_KEY = `books/${BOOK_ID}/uploads/cover.0123456789abcdef0123456789abcdef.png`;
const GENERATED_PAGE_KEY = `books/${BOOK_ID}/pages/${PAGE_ID}.png`;
const GENERATED_COVER_KEY = `books/${BOOK_ID}/cover.png`;

const ORIGINAL_ENV = { ...process.env };

describe("pendingAssetDeletion retry queue", () => {
  beforeEach(() => {
    mocks.upsert.mockResolvedValue({ id: "pad_1" });
    mocks.findMany.mockResolvedValue([]);
    mocks.deleteMany.mockResolvedValue({ count: 1 });
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.bookFindUnique.mockResolvedValue(null);
    mocks.pageFindUnique.mockResolvedValue(null);
    mocks.deleteUploadedImage.mockResolvedValue(undefined);
    mocks.deleteBookAssets.mockResolvedValue(undefined);
    mocks.runGenerationWatchdog.mockResolvedValue({
      scanned: 0,
      requeued: 0,
      failed: 0,
      skipped: 0,
    });
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("enqueues valid uploaded image keys and book prefixes, sanitizing error text", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { enqueuePendingAssetDeletion } = await import("@/lib/pendingAssetDeletion");

    const queuedUpload = await enqueuePendingAssetDeletion(
      "uploaded_image",
      UPLOADED_PAGE_KEY,
      new Error("R2 timeout\nline2\t" + "x".repeat(400))
    );
    expect(queuedUpload).toBe(true);
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
    const call = mocks.upsert.mock.calls[0][0];
    expect(call.where).toEqual({
      kind_target: { kind: "uploaded_image", target: UPLOADED_PAGE_KEY },
    });
    expect(call.create.kind).toBe("uploaded_image");
    expect(call.create.target).toBe(UPLOADED_PAGE_KEY);
    expect(call.create.attempts).toBe(1);
    expect(call.create.lastError).not.toContain("\n");
    expect(call.create.lastError.length).toBeLessThanOrEqual(300);
    expect(call.update.attempts).toEqual({ increment: 1 });

    const queuedBook = await enqueuePendingAssetDeletion(
      "book_prefix",
      BOOK_ID,
      new Error("R2 list failed")
    );
    expect(queuedBook).toBe(true);
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
    expect(mocks.upsert.mock.calls[1][0].where).toEqual({
      kind_target: { kind: "book_prefix", target: BOOK_ID },
    });

    errorLog.mockRestore();
  });

  it("refuses to enqueue AI-generated keys or invalid book IDs", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { enqueuePendingAssetDeletion } = await import("@/lib/pendingAssetDeletion");

    expect(await enqueuePendingAssetDeletion("uploaded_image", GENERATED_PAGE_KEY)).toBe(false);
    expect(await enqueuePendingAssetDeletion("uploaded_image", GENERATED_COVER_KEY)).toBe(false);
    expect(await enqueuePendingAssetDeletion("uploaded_image", "../escape.png")).toBe(false);
    expect(await enqueuePendingAssetDeletion("book_prefix", "../escape")).toBe(false);
    expect(await enqueuePendingAssetDeletion("book_prefix", "not-a-cuid")).toBe(false);
    expect(mocks.upsert).not.toHaveBeenCalled();

    errorLog.mockRestore();
  });

  it("survives DB errors while enqueuing and emits an operator alert", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.upsert.mockRejectedValueOnce(new Error("D1 unavailable"));
    const { enqueuePendingAssetDeletion } = await import("@/lib/pendingAssetDeletion");

    const queued = await enqueuePendingAssetDeletion(
      "uploaded_image",
      UPLOADED_COVER_KEY,
      new Error("R2 down")
    );
    expect(queued).toBe(false);
    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][pending_asset_deletion_enqueue_failed]"),
      expect.any(Error)
    );

    errorLog.mockRestore();
  });

  it("retries queued uploaded images and deleted book prefixes in updatedAt-asc order and removes succeeded rows", async () => {
    mocks.findMany.mockResolvedValueOnce([
      {
        id: "pad_upload_page",
        kind: "uploaded_image",
        target: UPLOADED_PAGE_KEY,
        attempts: 1,
      },
      {
        id: "pad_upload_cover",
        kind: "uploaded_image",
        target: UPLOADED_COVER_KEY,
        attempts: 2,
      },
      {
        id: "pad_book",
        kind: "book_prefix",
        target: BOOK_ID,
        attempts: 1,
      },
    ]);
    // Page and Book no longer point to the queued targets.
    mocks.pageFindUnique.mockResolvedValueOnce({ imageStorageKey: GENERATED_PAGE_KEY });
    mocks.bookFindUnique
      .mockResolvedValueOnce({ coverStorageKey: GENERATED_COVER_KEY })
      .mockResolvedValueOnce(null);

    const { flushPendingAssetDeletions } = await import("@/lib/pendingAssetDeletion");
    const result = await flushPendingAssetDeletions({ limit: 25 });

    expect(mocks.findMany).toHaveBeenCalledWith({
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      take: 25,
    });
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_PAGE_KEY);
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_COVER_KEY);
    expect(mocks.deleteBookAssets).toHaveBeenCalledWith(BOOK_ID);
    expect(mocks.deleteMany).toHaveBeenCalledTimes(3);
    expect(result).toEqual({
      scanned: 3,
      deleted: 3,
      failed: 0,
      skipped: 0,
    });
  });

  it("preserves failed entries, increments attempts, advances updatedAt, and emits alerts", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.findMany.mockResolvedValueOnce([
      {
        id: "pad_fail",
        kind: "uploaded_image",
        target: UPLOADED_PAGE_KEY,
        attempts: 2,
      },
      {
        id: "pad_ok",
        kind: "uploaded_image",
        target: UPLOADED_COVER_KEY,
        attempts: 1,
      },
    ]);
    mocks.deleteUploadedImage
      .mockRejectedValueOnce(new Error("R2 503"))
      .mockResolvedValueOnce(undefined);

    const { flushPendingAssetDeletions } = await import("@/lib/pendingAssetDeletion");
    const result = await flushPendingAssetDeletions();

    expect(result).toEqual({
      scanned: 2,
      deleted: 1,
      failed: 1,
      skipped: 0,
    });
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "pad_fail" },
      data: expect.objectContaining({
        attempts: { increment: 1 },
        lastError: "R2 503",
        updatedAt: expect.any(Date),
      }),
    });
    expect(mocks.deleteMany).toHaveBeenCalledTimes(1);
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { id: "pad_ok" } });
    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][pending_asset_deletion_retry_failed]"),
      expect.any(Error)
    );
    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][pending_asset_deletion_unresolved]")
    );

    errorLog.mockRestore();
  });

  it("refuses to delete assets still referenced by a live page or book, and cleans up invalid rows", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.findMany.mockResolvedValueOnce([
      {
        id: "pad_live_page",
        kind: "uploaded_image",
        target: UPLOADED_PAGE_KEY,
        attempts: 1,
      },
      {
        id: "pad_live_cover",
        kind: "uploaded_image",
        target: UPLOADED_COVER_KEY,
        attempts: 1,
      },
      {
        id: "pad_live_book",
        kind: "book_prefix",
        target: BOOK_ID,
        attempts: 1,
      },
      {
        id: "pad_bad_ai_key",
        kind: "uploaded_image",
        target: GENERATED_PAGE_KEY,
        attempts: 1,
      },
      {
        id: "pad_unknown_kind",
        kind: "other",
        target: UPLOADED_PAGE_KEY,
        attempts: 1,
      },
    ]);
    mocks.pageFindUnique.mockResolvedValueOnce({ imageStorageKey: UPLOADED_PAGE_KEY });
    mocks.bookFindUnique
      .mockResolvedValueOnce({ coverStorageKey: UPLOADED_COVER_KEY })
      .mockResolvedValueOnce({ id: BOOK_ID });

    const { flushPendingAssetDeletions } = await import("@/lib/pendingAssetDeletion");
    const result = await flushPendingAssetDeletions();

    expect(mocks.deleteUploadedImage).not.toHaveBeenCalled();
    expect(mocks.deleteBookAssets).not.toHaveBeenCalled();
    expect(mocks.deleteMany).toHaveBeenCalledTimes(5);
    expect(result).toEqual({
      scanned: 5,
      deleted: 0,
      failed: 0,
      skipped: 5,
    });

    errorLog.mockRestore();
  });

  it("runs flushPendingAssetDeletions from the generation-watchdog cron without failing the watchdog when flush throws", async () => {
    process.env.CRON_SECRET = "watchdog-secret";
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.findMany.mockResolvedValueOnce([
      {
        id: "pad_1",
        kind: "uploaded_image",
        target: UPLOADED_PAGE_KEY,
        attempts: 1,
      },
    ]);

    const { GET } = await import("@/app/api/cron/generation-watchdog/route");
    const okRes = await GET(
      new Request("http://localhost/api/cron/generation-watchdog", {
        headers: { authorization: "Bearer watchdog-secret" },
      })
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.success).toBe(true);
    expect(okBody.data.pendingAssetDeletions).toEqual({
      scanned: 1,
      deleted: 1,
      failed: 0,
      skipped: 0,
    });
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_PAGE_KEY);

    // Watchdog still succeeds even if PendingAssetDeletion query fails.
    mocks.findMany.mockRejectedValueOnce(new Error("D1 temp failure"));
    const resilientRes = await GET(
      new Request("http://localhost/api/cron/generation-watchdog", {
        headers: { authorization: "Bearer watchdog-secret" },
      })
    );
    expect(resilientRes.status).toBe(200);
    const resilientBody = await resilientRes.json();
    expect(resilientBody.success).toBe(true);
    expect(resilientBody.data.pendingAssetDeletions).toBeNull();
    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][pending_asset_deletion_flush_error]"),
      expect.any(Error)
    );

    errorLog.mockRestore();
  });

  it("defines the additive PendingAssetDeletion D1 migration with idempotent guards", async () => {
    const migration = await readFile(
      path.resolve("migrations/0006_pending_asset_deletion.sql"),
      "utf8"
    );

    expect(migration).toMatch(/CREATE TABLE IF NOT EXISTS "PendingAssetDeletion"/);
    expect(migration).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "PendingAssetDeletion_kind_target_key"/
    );
    expect(migration).toMatch(
      /CREATE INDEX IF NOT EXISTS "PendingAssetDeletion_updatedAt_idx"/
    );
  });
});
