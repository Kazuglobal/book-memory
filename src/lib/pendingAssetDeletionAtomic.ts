import "server-only";
import { getD1 } from "./cloudflare";
import { FREE_PLAN_KEY } from "./constants";
import { createDatabaseId, isD1Runtime } from "./d1Atomic";
import { prisma } from "./prisma";
import { isUploadedAssetStorageKey } from "./storage/storageKey";
import { isValidId } from "./validation";

export interface SwapPageImageOutboxInput {
  pageId: string;
  bookId: string;
  expectedKey: string | null;
  nextKey: string | null;
}

export interface SwapCoverImageOutboxInput {
  bookId: string;
  expectedKey: string | null;
  nextKey: string | null;
}

/**
 * D1 transactional outbox for page image swaps/restores:
 * - Updates Page.imageStorageKey ONLY if it still equals expectedKey.
 * - If expectedKey is an uploaded photo and the update succeeds, atomically
 *   inserts (uploaded_image, expectedKey) into PendingAssetDeletion in the
 *   exact same D1 batch so a crash or R2 outage right after commit can never
 *   orphan the unlinked photo.
 * - If nextKey is a newly uploaded photo and the conditional update misses
 *   (409 race or book deleted), atomically inserts (uploaded_image, nextKey)
 *   into PendingAssetDeletion in the same batch so the discarded upload is
 *   also guaranteed to be cleaned up.
 */
export async function swapPageImageWithDeletionOutboxD1(
  db: D1Database,
  input: SwapPageImageOutboxInput
): Promise<{ updated: boolean }> {
  const { pageId, bookId, expectedKey, nextKey } = input;
  const now = new Date().toISOString();
  const enqueueOld =
    expectedKey !== null &&
    expectedKey !== nextKey &&
    isUploadedAssetStorageKey(expectedKey);
  const enqueueWrittenOnMiss =
    nextKey !== null && isUploadedAssetStorageKey(nextKey);

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        'UPDATE "Page" SET "imageStorageKey" = ? ' +
          'WHERE "id" = ? AND "bookId" = ? AND "imageStorageKey" IS ?'
      )
      .bind(nextKey, pageId, bookId, expectedKey),
  ];

  if (enqueueOld && expectedKey) {
    statements.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO "PendingAssetDeletion" ' +
            '("id", "kind", "target", "attempts", "lastError", "createdAt", "updatedAt") ' +
            "SELECT ?, 'uploaded_image', ?, 1, NULL, ?, ? " +
            'WHERE EXISTS (SELECT 1 FROM "Page" WHERE "id" = ? AND "bookId" = ? AND "imageStorageKey" IS ?) ' +
            'AND NOT EXISTS (SELECT 1 FROM "Page" WHERE "id" = ? AND "imageStorageKey" = ?)'
        )
        .bind(
          createDatabaseId(),
          expectedKey,
          now,
          now,
          pageId,
          bookId,
          nextKey,
          pageId,
          expectedKey
        )
    );
  }

  if (enqueueWrittenOnMiss && nextKey) {
    statements.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO "PendingAssetDeletion" ' +
            '("id", "kind", "target", "attempts", "lastError", "createdAt", "updatedAt") ' +
            "SELECT ?, 'uploaded_image', ?, 1, NULL, ?, ? " +
            'WHERE NOT EXISTS (SELECT 1 FROM "Page" WHERE "id" = ? AND "bookId" = ? AND "imageStorageKey" = ?)'
        )
        .bind(createDatabaseId(), nextKey, now, now, pageId, bookId, nextKey)
    );
  }

  const results = await db.batch(statements);
  return { updated: Number(results[0]?.meta?.changes ?? 0) === 1 };
}

export async function swapPageImageWithDeletionOutbox(
  input: SwapPageImageOutboxInput
): Promise<{ updated: boolean }> {
  if (isD1Runtime()) {
    const db = getD1();
    if (!db) throw new Error("D1 is unavailable");
    return swapPageImageWithDeletionOutboxD1(db, input);
  }

  const { pageId, bookId, expectedKey, nextKey } = input;
  const now = new Date();
  const enqueueOld =
    expectedKey !== null &&
    expectedKey !== nextKey &&
    isUploadedAssetStorageKey(expectedKey);
  const enqueueWrittenOnMiss =
    nextKey !== null && isUploadedAssetStorageKey(nextKey);

  return prisma.$transaction(async (tx) => {
    const { count } = await tx.page.updateMany({
      where: { id: pageId, bookId, imageStorageKey: expectedKey },
      data: { imageStorageKey: nextKey },
    });
    if (count === 1) {
      if (enqueueOld && expectedKey) {
        await tx.pendingAssetDeletion.upsert({
          where: { kind_target: { kind: "uploaded_image", target: expectedKey } },
          create: {
            kind: "uploaded_image",
            target: expectedKey,
            attempts: 1,
            lastError: null,
          },
          update: { updatedAt: now },
        });
      }
      return { updated: true };
    }
    if (enqueueWrittenOnMiss && nextKey) {
      await tx.pendingAssetDeletion.upsert({
        where: { kind_target: { kind: "uploaded_image", target: nextKey } },
        create: {
          kind: "uploaded_image",
          target: nextKey,
          attempts: 1,
          lastError: null,
        },
        update: { updatedAt: now },
      });
    }
    return { updated: false };
  });
}

/**
 * D1 transactional outbox for cover image swaps/restores (same guarantees as
 * swapPageImageWithDeletionOutboxD1 for Book.coverStorageKey).
 */
export async function swapCoverImageWithDeletionOutboxD1(
  db: D1Database,
  input: SwapCoverImageOutboxInput
): Promise<{ updated: boolean }> {
  const { bookId, expectedKey, nextKey } = input;
  const now = new Date().toISOString();
  const enqueueOld =
    expectedKey !== null &&
    expectedKey !== nextKey &&
    isUploadedAssetStorageKey(expectedKey);
  const enqueueWrittenOnMiss =
    nextKey !== null && isUploadedAssetStorageKey(nextKey);

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        'UPDATE "Book" SET "coverStorageKey" = ?, "updatedAt" = ? ' +
          'WHERE "id" = ? AND "coverStorageKey" IS ?'
      )
      .bind(nextKey, now, bookId, expectedKey),
  ];

  if (enqueueOld && expectedKey) {
    statements.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO "PendingAssetDeletion" ' +
            '("id", "kind", "target", "attempts", "lastError", "createdAt", "updatedAt") ' +
            "SELECT ?, 'uploaded_image', ?, 1, NULL, ?, ? " +
            'WHERE EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "coverStorageKey" IS ?) ' +
            'AND NOT EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "coverStorageKey" = ?)'
        )
        .bind(
          createDatabaseId(),
          expectedKey,
          now,
          now,
          bookId,
          nextKey,
          bookId,
          expectedKey
        )
    );
  }

  if (enqueueWrittenOnMiss && nextKey) {
    statements.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO "PendingAssetDeletion" ' +
            '("id", "kind", "target", "attempts", "lastError", "createdAt", "updatedAt") ' +
            "SELECT ?, 'uploaded_image', ?, 1, NULL, ?, ? " +
            'WHERE NOT EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "coverStorageKey" = ?)'
        )
        .bind(createDatabaseId(), nextKey, now, now, bookId, nextKey)
    );
  }

  const results = await db.batch(statements);
  return { updated: Number(results[0]?.meta?.changes ?? 0) === 1 };
}

export async function swapCoverImageWithDeletionOutbox(
  input: SwapCoverImageOutboxInput
): Promise<{ updated: boolean }> {
  if (isD1Runtime()) {
    const db = getD1();
    if (!db) throw new Error("D1 is unavailable");
    return swapCoverImageWithDeletionOutboxD1(db, input);
  }

  const { bookId, expectedKey, nextKey } = input;
  const now = new Date();
  const enqueueOld =
    expectedKey !== null &&
    expectedKey !== nextKey &&
    isUploadedAssetStorageKey(expectedKey);
  const enqueueWrittenOnMiss =
    nextKey !== null && isUploadedAssetStorageKey(nextKey);

  return prisma.$transaction(async (tx) => {
    const { count } = await tx.book.updateMany({
      where: { id: bookId, coverStorageKey: expectedKey },
      data: { coverStorageKey: nextKey },
    });
    if (count === 1) {
      if (enqueueOld && expectedKey) {
        await tx.pendingAssetDeletion.upsert({
          where: { kind_target: { kind: "uploaded_image", target: expectedKey } },
          create: {
            kind: "uploaded_image",
            target: expectedKey,
            attempts: 1,
            lastError: null,
          },
          update: { updatedAt: now },
        });
      }
      return { updated: true };
    }
    if (enqueueWrittenOnMiss && nextKey) {
      await tx.pendingAssetDeletion.upsert({
        where: { kind_target: { kind: "uploaded_image", target: nextKey } },
        create: {
          kind: "uploaded_image",
          target: nextKey,
          attempts: 1,
          lastError: null,
        },
        update: { updatedAt: now },
      });
    }
    return { updated: false };
  });
}

/**
 * Atomically:
 * 1. Marks an unrefunded held payment as refundReviewStatus="required" (RR3-05)
 *    when heldPaymentId is supplied and still paid/none.
 * 2. Deletes the Book row (which sets Payment.bookId = NULL via FK).
 * 3. Records a book_prefix sweep reservation in PendingAssetDeletion in the
 *    exact same D1 batch so a Worker stop or R2 failure during the post-delete
 *    second sweep can never orphan concurrent uploads.
 */
export async function deleteBookWithAssetDeletionOutboxD1(
  db: D1Database,
  bookId: string,
  heldPaymentId: string | null = null
): Promise<void> {
  if (!isValidId(bookId)) {
    throw new Error(`Invalid bookId for asset deletion outbox: ${bookId}`);
  }
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  if (heldPaymentId) {
    statements.push(
      db
        .prepare(
          'UPDATE "Payment" SET "refundReviewStatus" = \'required\', "updatedAt" = ? ' +
            'WHERE "id" = ? AND "bookId" = ? AND "status" = \'paid\' AND "plan" <> ? ' +
            'AND "refundReviewStatus" = \'none\''
        )
        // A free mini-book took no payment: never put it under review.
        .bind(now, heldPaymentId, bookId, FREE_PLAN_KEY)
    );
  }
  statements.push(
    db.prepare('DELETE FROM "Book" WHERE "id" = ?').bind(bookId),
    db
      .prepare(
        'INSERT OR IGNORE INTO "PendingAssetDeletion" ' +
          '("id", "kind", "target", "attempts", "lastError", "createdAt", "updatedAt") ' +
          "SELECT ?, 'book_prefix', ?, 1, NULL, ?, ? " +
          'WHERE NOT EXISTS (SELECT 1 FROM "Book" WHERE "id" = ?)'
      )
      .bind(createDatabaseId(), bookId, now, now, bookId)
  );
  await db.batch(statements);
}

export async function deleteBookWithAssetDeletionOutbox(
  bookId: string,
  heldPaymentId: string | null = null
): Promise<void> {
  if (!isValidId(bookId)) {
    throw new Error(`Invalid bookId for asset deletion outbox: ${bookId}`);
  }
  if (isD1Runtime()) {
    const db = getD1();
    if (!db) throw new Error("D1 is unavailable");
    await deleteBookWithAssetDeletionOutboxD1(db, bookId, heldPaymentId);
    return;
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    if (heldPaymentId) {
      await tx.payment.updateMany({
        where: {
          id: heldPaymentId,
          bookId,
          status: "paid",
          plan: { not: FREE_PLAN_KEY },
          refundReviewStatus: "none",
        },
        data: { refundReviewStatus: "required" },
      });
    }
    await tx.book.delete({ where: { id: bookId } });
    await tx.pendingAssetDeletion.upsert({
      where: { kind_target: { kind: "book_prefix", target: bookId } },
      create: {
        kind: "book_prefix",
        target: bookId,
        attempts: 1,
        lastError: null,
      },
      update: { updatedAt: now },
    });
  });
}
