import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...params: unknown[]): unknown[];
    get(...params: unknown[]): unknown;
  };
}

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (location: string) => NodeSqliteDatabase;
};

const migration = await import("../../scripts/lib/migrate-legacy-claim-tokens.mjs");

function sha256Verifier(raw: string): string {
  return `sha256:${createHash("sha256").update(raw).digest("hex")}`;
}

describe("legacy checkout claim token migration", () => {
  it("hashes active plaintext tokens, clears expired/terminal rows, and skips already-hashed tokens", () => {
    const now = Date.parse("2026-12-02T12:00:00.000Z");
    const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    const eightHoursAgo = new Date(now - 8 * 60 * 60 * 1000).toISOString();
    const existingHash = sha256Verifier("already-hashed");

    const plan = migration.planLegacyClaimTokenMigration(
      [
        {
          id: "pay_pending_old",
          status: "pending",
          ownerClaimToken: "plain-uuid-pending",
          bookId: null,
          createdAt: eightHoursAgo,
          bookCreatedAt: null,
        },
        {
          id: "pay_paid_recent_book",
          status: "paid",
          ownerClaimToken: "plain-uuid-active-book",
          bookId: "book_1",
          createdAt: eightHoursAgo,
          bookCreatedAt: oneHourAgo,
        },
        {
          id: "pay_paid_expired_book",
          status: "paid",
          ownerClaimToken: "plain-uuid-expired-book",
          bookId: "book_2",
          createdAt: eightHoursAgo,
          bookCreatedAt: eightHoursAgo,
        },
        {
          id: "pay_failed_unlinked",
          status: "failed",
          ownerClaimToken: "plain-uuid-failed",
          bookId: null,
          createdAt: oneHourAgo,
          bookCreatedAt: null,
        },
        {
          id: "pay_deleted_book_old",
          status: "paid",
          ownerClaimToken: "plain-uuid-deleted-book",
          bookId: null,
          createdAt: eightHoursAgo,
          bookCreatedAt: null,
        },
        {
          id: "pay_already_hashed",
          status: "pending",
          ownerClaimToken: existingHash,
          bookId: null,
          createdAt: oneHourAgo,
          bookCreatedAt: null,
        },
      ],
      now
    );

    expect(plan.toHash).toEqual([
      {
        id: "pay_pending_old",
        previousToken: "plain-uuid-pending",
        nextToken: sha256Verifier("plain-uuid-pending"),
      },
      {
        id: "pay_paid_recent_book",
        previousToken: "plain-uuid-active-book",
        nextToken: sha256Verifier("plain-uuid-active-book"),
      },
    ]);
    expect(plan.toClear).toEqual([
      { id: "pay_paid_expired_book", previousToken: "plain-uuid-expired-book" },
      { id: "pay_failed_unlinked", previousToken: "plain-uuid-failed" },
      { id: "pay_deleted_book_old", previousToken: "plain-uuid-deleted-book" },
    ]);
    expect(plan.alreadyHashed).toBe(1);
  });

  it("migrates real SQLite Payment rows idempotently with optimistic CAS guards and leaves zero plaintext tokens", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const file of [
      "migrations/0001_cloudflare_d1_baseline.sql",
      "migrations/0002_gemini_daily_quota.sql",
      "migrations/0003_generation_liveness.sql",
      "migrations/0004_generation_requeue_count.sql",
      "migrations/0005_payment_refund_review.sql",
    ]) {
      db.exec(await readFile(path.resolve(file), "utf8"));
    }

    const now = Date.parse("2026-12-02T12:00:00.000Z");
    const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    const eightHoursAgo = new Date(now - 8 * 60 * 60 * 1000).toISOString();

    db.exec(`
      INSERT INTO "Interview" ("id", "status", "createdAt", "updatedAt") VALUES ('int_1', 'completed', '${eightHoursAgo}', '${eightHoursAgo}');
      INSERT INTO "Book" ("id", "interviewId", "title", "status", "isLatest", "createdAt", "updatedAt") VALUES ('book_recent', 'int_1', 'T', 'completed', 1, '${oneHourAgo}', '${oneHourAgo}');
      INSERT INTO "Payment" ("id", "interviewId", "email", "type", "illustrationStyle", "plan", "pageCount", "amountYen", "stripeSessionId", "status", "ownerClaimToken", "bookId", "createdAt", "updatedAt")
        VALUES
          ('pay_pending', 'int_1', 'a@b.test', 'initial', 'watercolor', 'light', 4, 1280, 'cs_1', 'pending', 'legacy-plain-1', NULL, '${eightHoursAgo}', '${eightHoursAgo}'),
          ('pay_active_book', 'int_1', 'a@b.test', 'regenerate', 'watercolor', 'light', 4, 1280, 'cs_2', 'paid', 'legacy-plain-2', 'book_recent', '${eightHoursAgo}', '${eightHoursAgo}'),
          ('pay_failed', 'int_1', 'a@b.test', 'regenerate', 'watercolor', 'light', 4, 1280, 'cs_3', 'failed', 'legacy-plain-3', NULL, '${oneHourAgo}', '${oneHourAgo}');
    `);

    const rows = db.prepare(migration.SELECT_LEGACY_CLAIM_TOKEN_ROWS_SQL).all();
    const plan = migration.planLegacyClaimTokenMigration(rows, now);
    const statements = migration.buildLegacyClaimTokenSqlStatements(plan);
    expect(statements.length).toBe(3);
    for (const stmt of statements) {
      db.exec(stmt);
    }

    const remaining = db.prepare(migration.COUNT_REMAINING_LEGACY_TOKENS_SQL).get() as {
      remaining: number;
    };
    expect(remaining.remaining).toBe(0);

    const pPending = db.prepare('SELECT "ownerClaimToken" FROM "Payment" WHERE "id" = ?').get("pay_pending") as {
      ownerClaimToken: string | null;
    };
    const pActiveBook = db.prepare('SELECT "ownerClaimToken" FROM "Payment" WHERE "id" = ?').get("pay_active_book") as {
      ownerClaimToken: string | null;
    };
    const pFailed = db.prepare('SELECT "ownerClaimToken" FROM "Payment" WHERE "id" = ?').get("pay_failed") as {
      ownerClaimToken: string | null;
    };
    expect(pPending.ownerClaimToken).toBe(sha256Verifier("legacy-plain-1"));
    expect(pActiveBook.ownerClaimToken).toBe(sha256Verifier("legacy-plain-2"));
    expect(pFailed.ownerClaimToken).toBeNull();

    // Second run is a clean no-op (idempotent).
    const secondRows = db.prepare(migration.SELECT_LEGACY_CLAIM_TOKEN_ROWS_SQL).all();
    expect(secondRows).toEqual([]);
  });
});
