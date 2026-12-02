import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...params: unknown[]): unknown[];
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
}

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (location: string) => NodeSqliteDatabase;
};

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

  it("atomically unlinks references and reserves PendingAssetDeletion rows inside a single D1 SQLite batch", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const file of [
      "migrations/0001_cloudflare_d1_baseline.sql",
      "migrations/0002_gemini_daily_quota.sql",
      "migrations/0003_generation_liveness.sql",
      "migrations/0004_generation_requeue_count.sql",
      "migrations/0005_payment_refund_review.sql",
      "migrations/0006_pending_asset_deletion.sql",
    ]) {
      db.exec(await readFile(path.resolve(file), "utf8"));
    }

    const oldPageUpload = `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.11111111111111111111111111111111.png`;
    const newPageUpload = `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.22222222222222222222222222222222.png`;
    const losingPageUpload = `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.33333333333333333333333333333333.png`;
    const oldCoverUpload = `books/${BOOK_ID}/uploads/cover.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png`;
    const newCoverUpload = `books/${BOOK_ID}/uploads/cover.bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png`;

    db.exec(`
      INSERT INTO "Interview" ("id", "status", "createdAt", "updatedAt")
        VALUES ('clxintidvalidabcde12345', 'completed', datetime('now'), datetime('now'));
      INSERT INTO "Book" ("id", "interviewId", "title", "status", "isLatest", "coverStorageKey", "createdAt", "updatedAt")
        VALUES ('${BOOK_ID}', 'clxintidvalidabcde12345', 'T', 'completed', 1, '${oldCoverUpload}', datetime('now'), datetime('now'));
      INSERT INTO "Page" ("id", "bookId", "pageIndex", "text", "imageStorageKey", "imageStatus", "createdAt")
        VALUES ('${PAGE_ID}', '${BOOK_ID}', 0, 'hello', '${oldPageUpload}', 'completed', datetime('now'));
      INSERT INTO "Payment" ("id", "interviewId", "email", "type", "illustrationStyle", "plan", "pageCount", "amountYen", "stripeSessionId", "status", "bookId", "refundReviewStatus", "createdAt", "updatedAt")
        VALUES ('clxpayidvalidabcde12345', 'clxintidvalidabcde12345', 'a@b.test', 'initial', 'watercolor', 'light', 4, 1280, 'cs_batch_test', 'paid', '${BOOK_ID}', 'none', datetime('now'), datetime('now'));
    `);

    const makeD1Shim = () => {
      const makeStmt = (sql: string, bound: unknown[] = []) => ({
        bind: (...params: unknown[]) => makeStmt(sql, params),
        _sql: sql,
        _bound: bound,
      });
      return {
        prepare: (sql: string) => makeStmt(sql),
        batch: async (stmts: Array<{ _sql: string; _bound: unknown[] }>) => {
          db.exec("BEGIN");
          try {
            const results = stmts.map((s) => {
              const info = db.prepare(s._sql).run(...s._bound);
              return { success: true, results: [], meta: { changes: Number(info.changes ?? 0) } };
            });
            db.exec("COMMIT");
            return results;
          } catch (err) {
            db.exec("ROLLBACK");
            throw err;
          }
        },
      };
    };

    const d1 = makeD1Shim();
    const {
      swapPageImageWithDeletionOutboxD1,
      swapCoverImageWithDeletionOutboxD1,
      deleteBookWithAssetDeletionOutboxD1,
    } = await import("@/lib/pendingAssetDeletionAtomic");

    // 1. Page replace WIN: updates Page and atomically queues oldPageUpload (not newPageUpload).
    const winRes = await swapPageImageWithDeletionOutboxD1(d1 as unknown as D1Database, {
      pageId: PAGE_ID,
      bookId: BOOK_ID,
      expectedKey: oldPageUpload,
      nextKey: newPageUpload,
    });
    expect(winRes.updated).toBe(true);
    let queued = db.prepare('SELECT "kind", "target" FROM "PendingAssetDeletion" ORDER BY "target"').all();
    expect(queued).toEqual([{ kind: "uploaded_image", target: oldPageUpload }]);

    // 2. Page replace LOSE (stale expectedKey): leaves Page on newPageUpload and atomically queues losingPageUpload.
    const loseRes = await swapPageImageWithDeletionOutboxD1(d1 as unknown as D1Database, {
      pageId: PAGE_ID,
      bookId: BOOK_ID,
      expectedKey: oldPageUpload,
      nextKey: losingPageUpload,
    });
    expect(loseRes.updated).toBe(false);
    queued = db.prepare('SELECT "kind", "target" FROM "PendingAssetDeletion" ORDER BY "target"').all();
    expect(queued).toEqual([
      { kind: "uploaded_image", target: oldPageUpload },
      { kind: "uploaded_image", target: losingPageUpload },
    ]);

    // 3. Page restore WIN: restores to GENERATED_PAGE_KEY and atomically queues newPageUpload.
    const restoreWin = await swapPageImageWithDeletionOutboxD1(d1 as unknown as D1Database, {
      pageId: PAGE_ID,
      bookId: BOOK_ID,
      expectedKey: newPageUpload,
      nextKey: GENERATED_PAGE_KEY,
    });
    expect(restoreWin.updated).toBe(true);
    queued = db.prepare('SELECT "kind", "target" FROM "PendingAssetDeletion" ORDER BY "target"').all();
    expect(queued).toEqual([
      { kind: "uploaded_image", target: oldPageUpload },
      { kind: "uploaded_image", target: newPageUpload },
      { kind: "uploaded_image", target: losingPageUpload },
    ]);

    // 4. Cover replace WIN: updates Book.coverStorageKey and atomically queues oldCoverUpload.
    const coverWin = await swapCoverImageWithDeletionOutboxD1(d1 as unknown as D1Database, {
      bookId: BOOK_ID,
      expectedKey: oldCoverUpload,
      nextKey: newCoverUpload,
    });
    expect(coverWin.updated).toBe(true);
    expect(
      db.prepare('SELECT "target" FROM "PendingAssetDeletion" WHERE "target" = ?').get(oldCoverUpload)
    ).toEqual({ target: oldCoverUpload });

    // 5. Book delete: atomically marks heldPayment refundReviewStatus='required', deletes Book (setting Payment.bookId=NULL), AND queues book_prefix in the same D1 batch.
    await deleteBookWithAssetDeletionOutboxD1(
      d1 as unknown as D1Database,
      BOOK_ID,
      "clxpayidvalidabcde12345"
    );
    expect(db.prepare('SELECT "id" FROM "Book" WHERE "id" = ?').get(BOOK_ID)).toBeUndefined();
    expect(
      db
        .prepare('SELECT "refundReviewStatus", "bookId" FROM "Payment" WHERE "id" = ?')
        .get("clxpayidvalidabcde12345")
    ).toEqual({ refundReviewStatus: "required", bookId: null });
    expect(
      db.prepare('SELECT "kind", "target" FROM "PendingAssetDeletion" WHERE "kind" = ?').all("book_prefix")
    ).toEqual([{ kind: "book_prefix", target: BOOK_ID }]);
  });
});
