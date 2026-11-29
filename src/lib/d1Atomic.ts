import { randomBytes, randomUUID } from "node:crypto";
import { getD1 } from "./cloudflare";
import { bookContentCondition, type BookTextContent } from "./bookContentGuard";

/** CUID-shaped, 96-bit random identifier for rows inserted by native D1 SQL. */
export function createDatabaseId(): string {
  return `c${randomBytes(12).toString("hex")}`;
}

export function isD1Runtime(): boolean {
  return getD1() !== null;
}

/**
 * The interview already has a latest book that is not failed (one isLatest
 * book per interview is a partial unique index), so this payment can never be
 * turned into a book. Callers refund it instead of leaving it `pending`.
 */
export class LatestBookConflictError extends Error {
  constructor(interviewId: string) {
    super(`Interview ${interviewId} already has a latest book that has not failed`);
    this.name = "LatestBookConflictError";
  }
}

export function isLatestBookUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed: Book\.interviewId/.test(error.message);
}

export async function claimPaymentAndCreateBookD1(input: {
  paymentId: string;
  stripePaymentIntentId: string | null;
  interviewId: string;
  title: string;
  authorName: string | null;
  ownerTokenSalt: string;
  isLatest: boolean;
  illustrationStyle: string;
}): Promise<{ claimed: boolean; bookId: string }> {
  const db = getD1();
  if (!db) throw new Error("D1 is unavailable");

  const bookId = createDatabaseId();
  const guardId = randomUUID();
  const now = new Date().toISOString();

  // A first book whose generation failed stays isLatest (its owner reaches
  // "make it again" from it). A new initial purchase replaces it, so it steps
  // down in the same batch — only while this payment is still unclaimed, so a
  // losing concurrent claim changes nothing. Completed/partial/generating
  // books are never demoted: that INSERT fails and the batch rolls back.
  const replaceFailedLatest = input.isLatest
    ? [
        db
          .prepare(
            'UPDATE "Book" SET "isLatest" = 0, "updatedAt" = ? ' +
              'WHERE "interviewId" = ? AND "isLatest" = 1 AND "status" = \'failed\' ' +
              'AND EXISTS (SELECT 1 FROM "Payment" WHERE "id" = ? AND "status" = \'pending\' ' +
              'AND "bookId" IS NULL)'
          )
          .bind(now, input.interviewId, input.paymentId),
      ]
    : [];

  try {
    // D1 batch() is transactional. The Book insert is conditional on the
    // Payment still being pending, the Payment update links that exact Book,
    // and the final CHECK guard aborts the whole batch unless both records are
    // present in their final state. A competing batch therefore commits all
    // three facts or none of them.
    await db.batch([
      ...replaceFailedLatest,
      db
        .prepare(
          'INSERT INTO "Book" ' +
            '("id", "interviewId", "title", "authorName", "ownerTokenSalt", "isLatest", ' +
            '"illustrationStyle", "status", "coverStatus", "createdAt", "updatedAt") ' +
            "SELECT ?, ?, ?, ?, ?, ?, ?, 'generating', 'pending', ?, ? " +
            'FROM "Payment" WHERE "id" = ? AND "status" = \'pending\' AND "bookId" IS NULL'
        )
        .bind(
          bookId,
          input.interviewId,
          input.title,
          input.authorName,
          input.ownerTokenSalt,
          input.isLatest ? 1 : 0,
          input.illustrationStyle,
          now,
          now,
          input.paymentId
        ),
      db
        .prepare(
          'UPDATE "Payment" SET "status" = \'paid\', "stripePaymentIntent" = ?, ' +
            '"bookId" = ?, "updatedAt" = ? WHERE "id" = ? AND "status" = \'pending\' ' +
            'AND "bookId" IS NULL AND EXISTS (SELECT 1 FROM "Book" WHERE "id" = ?)'
        )
        .bind(
          input.stripePaymentIntentId,
          bookId,
          now,
          input.paymentId,
          bookId
        ),
      db
        .prepare(
          'INSERT INTO "AtomicGuard" ("id", "ok") SELECT ?, CASE WHEN ' +
            'EXISTS (SELECT 1 FROM "Payment" WHERE "id" = ? AND "status" = \'paid\' ' +
            'AND "bookId" = ?) AND EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? ' +
            'AND "interviewId" = ?) THEN 1 ELSE 0 END'
        )
        .bind(guardId, input.paymentId, bookId, bookId, input.interviewId),
      db.prepare('DELETE FROM "AtomicGuard" WHERE "id" = ?').bind(guardId),
    ]);
    return { claimed: true, bookId };
  } catch (error) {
    const existing = await db
      .prepare('SELECT "bookId", "status" FROM "Payment" WHERE "id" = ?')
      .bind(input.paymentId)
      .first<{ bookId: string | null; status: string }>();
    if (existing?.bookId) return { claimed: false, bookId: existing.bookId };
    if (isLatestBookUniqueViolation(error)) throw new LatestBookConflictError(input.interviewId);
    throw error;
  }
}

export async function createInterviewWithFirstTurnD1(input: {
  shelfId?: string;
  authorName?: string;
  ownerTokenSalt: string;
  firstQuestion: string;
}): Promise<{ id: string }> {
  const db = getD1();
  if (!db) {
    throw new Error("D1 is unavailable");
  }

  const interviewId = createDatabaseId();
  const turnId = createDatabaseId();
  const now = new Date().toISOString();

  await db.batch([
    db
      .prepare(
        'INSERT INTO "Interview" ' +
          '("id", "status", "shelfId", "authorName", "ownerTokenSalt", "createdAt", "updatedAt") ' +
          "VALUES (?, 'active', ?, ?, ?, ?, ?)"
      )
      .bind(
        interviewId,
        input.shelfId ?? null,
        input.authorName ?? null,
        input.ownerTokenSalt,
        now,
        now
      ),
    db
      .prepare(
        'INSERT INTO "InterviewTurn" ' +
          '("id", "interviewId", "turnIndex", "role", "content", "createdAt") ' +
          "VALUES (?, ?, 0, 'assistant', ?, ?)"
      )
      .bind(turnId, interviewId, input.firstQuestion, now),
  ]);

  return { id: interviewId };
}

export async function deleteShelfD1(
  shelfId: string,
  deletablePackIds: string[]
): Promise<void> {
  const db = getD1();
  if (!db) {
    throw new Error("D1 is unavailable");
  }

  const deletePacks =
    deletablePackIds.length === 0
      ? db.prepare('DELETE FROM "ShelfPack" WHERE 0')
      : db
          .prepare(
            `DELETE FROM "ShelfPack" WHERE "shelfId" = ? AND "id" IN (${deletablePackIds
              .map(() => "?")
              .join(",")}) AND "status" <> 'paid'`
          )
          .bind(shelfId, ...deletablePackIds);

  await db.batch([
    db
      .prepare('UPDATE "Interview" SET "shelfId" = NULL, "updatedAt" = ? WHERE "shelfId" = ?')
      .bind(new Date().toISOString(), shelfId),
    db.prepare('DELETE FROM "ShelfBook" WHERE "shelfId" = ?').bind(shelfId),
    deletePacks,
    // A concurrently inserted or paid pack retains its FK and makes this final
    // statement fail, rolling the complete D1 batch back.
    db.prepare('DELETE FROM "Shelf" WHERE "id" = ?').bind(shelfId),
  ]);
}

export async function finalizeRegeneratedBookD1(input: {
  interviewId: string;
  sourceBookId: string;
  bookId: string;
  shelfId?: string | null;
  publishToShelf: boolean;
  shareExpiresAt: Date;
  generationStatus?: "completed" | "partial";
  reviewedContent?: BookTextContent | null;
}): Promise<void> {
  const db = getD1();
  if (!db) {
    throw new Error("D1 is unavailable");
  }

  const now = new Date().toISOString();
  const guardId = randomUUID();
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        'UPDATE "Book" SET "isLatest" = 0, "updatedAt" = ? ' +
          'WHERE "id" = ? AND "interviewId" = ? AND "isLatest" = 1'
      )
      .bind(now, input.sourceBookId, input.interviewId),
    db
      .prepare(
        'UPDATE "Book" SET "isLatest" = 1, "updatedAt" = ? ' +
          'WHERE "id" = ? AND "interviewId" = ? AND "isLatest" = 0 ' +
          'AND EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "interviewId" = ? ' +
          'AND "isLatest" = 0 AND "updatedAt" = ?)'
      )
      .bind(
        now,
        input.bookId,
        input.interviewId,
        input.sourceBookId,
        input.interviewId,
        now
      ),
  ];

  if (input.shelfId && input.publishToShelf) {
    const content = bookContentCondition(input.bookId, input.reviewedContent ?? null);
    statements.push(
      db
        .prepare('DELETE FROM "ShelfBook" WHERE "shelfId" = ? AND "bookId" = ? AND ' + content.sql)
        .bind(input.shelfId, input.sourceBookId, ...content.bindings),
      db
        .prepare(
          'INSERT OR IGNORE INTO "ShelfBook" ("id", "shelfId", "bookId", "createdAt") ' +
            "SELECT ?, ?, ?, ? WHERE " + content.sql
        )
        .bind(createDatabaseId(), input.shelfId, input.bookId, now, ...content.bindings),
      db
        .prepare(
          'INSERT OR IGNORE INTO "ShareLink" ' +
            '("id", "bookId", "uuid", "isPublic", "expiresAt", "createdAt") ' +
            "SELECT ?, ?, ?, 1, ?, ? WHERE " + content.sql
        )
        .bind(
          createDatabaseId(),
          input.bookId,
          randomUUID(),
          input.shareExpiresAt.toISOString(),
          now,
          ...content.bindings
        )
    );
  }

  if (input.generationStatus) {
    statements.push(
      db
        .prepare(
          'UPDATE "Book" SET "status" = ?, "updatedAt" = ? ' +
            'WHERE "id" = ? AND "status" = \'generating\''
        )
        .bind(input.generationStatus, now, input.bookId)
    );
  }

  statements.push(
    db
      .prepare(
        'INSERT INTO "AtomicGuard" ("id", "ok") SELECT ?, CASE WHEN ' +
          '(SELECT COUNT(*) FROM "Book" WHERE "interviewId" = ? AND "isLatest" = 1) = 1 ' +
          'AND EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "isLatest" = 1) ' +
          'AND EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "isLatest" = 0 AND "updatedAt" = ?) ' +
          (input.generationStatus
            ? 'AND EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "status" = ? AND "updatedAt" = ?) '
            : '') +
          "THEN 1 ELSE 0 END"
      )
      .bind(
        guardId,
        input.interviewId,
        input.bookId,
        input.sourceBookId,
        now,
        ...(input.generationStatus
          ? [input.bookId, input.generationStatus, now]
          : [])
      ),
    db.prepare('DELETE FROM "AtomicGuard" WHERE "id" = ?').bind(guardId)
  );

  await db.batch(statements);
}

/** Atomically finalizes an initial book and its public shelf artifacts. */
export async function finalizeGeneratedBookD1(input: {
  bookId: string;
  shelfId?: string | null;
  status: "completed" | "partial";
  publishToShelf: boolean;
  shareExpiresAt: Date;
  reviewedContent?: BookTextContent | null;
}): Promise<void> {
  const db = getD1();
  if (!db) throw new Error("D1 is unavailable");

  const now = new Date().toISOString();
  const guardId = randomUUID();
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        'UPDATE "Book" SET "status" = ?, "updatedAt" = ? ' +
          'WHERE "id" = ? AND "status" = \'generating\''
      )
      .bind(input.status, now, input.bookId),
  ];

  if (input.shelfId && input.publishToShelf) {
    const content = bookContentCondition(input.bookId, input.reviewedContent ?? null);
    statements.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO "ShelfBook" ("id", "shelfId", "bookId", "createdAt") SELECT ?, ?, ?, ? WHERE ' + content.sql
        )
        .bind(createDatabaseId(), input.shelfId, input.bookId, now, ...content.bindings),
      db
        .prepare(
          'INSERT OR IGNORE INTO "ShareLink" ' +
            '("id", "bookId", "uuid", "isPublic", "expiresAt", "createdAt") ' +
            'SELECT ?, ?, ?, 1, ?, ? WHERE ' + content.sql
        )
        .bind(
          createDatabaseId(),
          input.bookId,
          randomUUID(),
          input.shareExpiresAt.toISOString(),
          now,
          ...content.bindings
        )
    );
  }

  statements.push(
    db
      .prepare(
        'INSERT INTO "AtomicGuard" ("id", "ok") SELECT ?, CASE WHEN ' +
          'EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "status" = ? AND "updatedAt" = ?) ' +
          'THEN 1 ELSE 0 END'
      )
      .bind(guardId, input.bookId, input.status, now),
    db.prepare('DELETE FROM "AtomicGuard" WHERE "id" = ?').bind(guardId)
  );

  await db.batch(statements);
}

/** Non-queue generation can finish image status before publication moderation.
 * Compare the approved text at publication time without failing the purchase.
 */
export async function publishGeneratedBookD1(bookId: string, shelfId: string, expiresAt: Date, reviewedContent: BookTextContent | null) {
  const db = getD1();
  if (!db) throw new Error("D1 is unavailable");
  const content = bookContentCondition(bookId, reviewedContent);
  const now = new Date().toISOString();
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO "ShelfBook" ("id", "shelfId", "bookId", "createdAt") SELECT ?, ?, ?, ? WHERE ' + content.sql).bind(createDatabaseId(), shelfId, bookId, now, ...content.bindings),
    db.prepare('INSERT OR IGNORE INTO "ShareLink" ("id", "bookId", "uuid", "isPublic", "expiresAt", "createdAt") SELECT ?, ?, ?, 1, ?, ? WHERE ' + content.sql).bind(createDatabaseId(), bookId, randomUUID(), expiresAt.toISOString(), now, ...content.bindings),
  ]);
}

export async function ensurePublicShareLinkD1(
  bookId: string,
  expiresAt: Date
): Promise<void> {
  const db = getD1();
  if (!db) {
    throw new Error("D1 is unavailable");
  }
  const now = new Date().toISOString();
  await db
    .prepare(
      'INSERT OR IGNORE INTO "ShareLink" ' +
        '("id", "bookId", "uuid", "isPublic", "expiresAt", "createdAt") ' +
        "VALUES (?, ?, ?, 1, ?, ?)"
    )
    .bind(
      createDatabaseId(),
      bookId,
      randomUUID(),
      expiresAt.toISOString(),
      now
    )
    .run();
}

/**
 * Atomically marks an unrefunded payment as requiring manual refund review (if
 * still "none") and deletes the Book row in a single transactional D1 batch so
 * a failed delete never flips refundReviewStatus alone (RR3-05).
 */
export async function deleteBookWithRefundReviewD1(
  bookId: string,
  heldPaymentId: string | null
): Promise<void> {
  const db = getD1();
  if (!db) {
    throw new Error("D1 is unavailable");
  }
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  if (heldPaymentId) {
    statements.push(
      db
        .prepare(
          'UPDATE "Payment" SET "refundReviewStatus" = \'required\', "updatedAt" = ? ' +
            'WHERE "id" = ? AND "bookId" = ? AND "status" = \'paid\' AND "refundReviewStatus" = \'none\''
        )
        .bind(now, heldPaymentId, bookId)
    );
  }
  statements.push(db.prepare('DELETE FROM "Book" WHERE "id" = ?').bind(bookId));
  await db.batch(statements);
}
