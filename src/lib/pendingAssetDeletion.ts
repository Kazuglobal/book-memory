import "server-only";
import { prisma } from "./prisma";
import { bookAssetStorage } from "./storage";
import {
  isUploadedAssetStorageKey,
  parseCoverImageStorageKey,
  parsePageImageStorageKey,
} from "./storage/storageKey";
import { isValidId } from "./validation";

export type PendingAssetDeletionKind = "uploaded_image" | "book_prefix";

export interface FlushPendingAssetDeletionsResult {
  scanned: number;
  deleted: number;
  failed: number;
  skipped: number;
}

const DEFAULT_FLUSH_LIMIT = 50;
const MAX_FLUSH_LIMIT = 200;
const MAX_ERROR_LENGTH = 300;

function formatLastError(error: unknown): string | null {
  if (error === undefined || error === null) {
    return null;
  }
  const raw = error instanceof Error ? error.message : String(error);
  const cleaned = raw.replace(/[\x00-\x1f\x7f]+/g, " ").trim();
  if (!cleaned) {
    return null;
  }
  return cleaned.length > MAX_ERROR_LENGTH
    ? `${cleaned.slice(0, MAX_ERROR_LENGTH - 3)}...`
    : cleaned;
}

function isValidTarget(kind: string, target: string): kind is PendingAssetDeletionKind {
  if (kind === "uploaded_image") {
    return isUploadedAssetStorageKey(target);
  }
  if (kind === "book_prefix") {
    return isValidId(target);
  }
  return false;
}

async function isStillReferenced(
  kind: PendingAssetDeletionKind,
  target: string
): Promise<boolean> {
  if (kind === "book_prefix") {
    const book = await prisma.book.findUnique({
      where: { id: target },
      select: { id: true },
    });
    return book !== null;
  }

  const parsedPage = parsePageImageStorageKey(target);
  if (parsedPage && parsedPage.source === "uploaded") {
    const page = await prisma.page.findUnique({
      where: { id: parsedPage.pageId },
      select: { imageStorageKey: true },
    });
    return page?.imageStorageKey === target;
  }

  const parsedCover = parseCoverImageStorageKey(target);
  if (parsedCover && parsedCover.source === "uploaded") {
    const book = await prisma.book.findUnique({
      where: { id: parsedCover.bookId },
      select: { coverStorageKey: true },
    });
    return book?.coverStorageKey === target;
  }

  return true;
}

/**
 * Persists a failed private R2 asset deletion so the scheduled watchdog cron
 * retries it until storage confirms removal. Never throws: the caller has
 * already finished (or is already handling) its primary database transition.
 */
export async function enqueuePendingAssetDeletion(
  kind: PendingAssetDeletionKind,
  target: string,
  error?: unknown
): Promise<boolean> {
  if (!isValidTarget(kind, target)) {
    console.error(
      `[ALERT][pending_asset_deletion_invalid_target] kind=${kind} target=${target}`
    );
    return false;
  }

  const lastError = formatLastError(error);
  const now = new Date();
  try {
    await prisma.pendingAssetDeletion.upsert({
      where: { kind_target: { kind, target } },
      create: {
        kind,
        target,
        attempts: 1,
        lastError,
      },
      update: {
        attempts: { increment: 1 },
        lastError,
        updatedAt: now,
      },
    });
    console.error(
      `[ALERT][pending_asset_deletion_queued] kind=${kind} target=${target}`
    );
    return true;
  } catch (dbError) {
    console.error(
      `[ALERT][pending_asset_deletion_enqueue_failed] kind=${kind} target=${target}`,
      dbError
    );
    return false;
  }
}

/**
 * Clears an already-reserved outbox entry once immediate storage deletion
 * succeeds. Best effort: never throws so a succeeded R2 deletion is never
 * misreported as a failure (cron retry is idempotent if this DB call fails).
 */
export async function completePendingAssetDeletion(
  kind: PendingAssetDeletionKind,
  target: string
): Promise<void> {
  if (!isValidTarget(kind, target)) {
    return;
  }
  try {
    await prisma.pendingAssetDeletion.deleteMany({
      where: { kind, target },
    });
  } catch (dbError) {
    console.warn(
      `[pendingAssetDeletion] failed to clear completed reservation kind=${kind} target=${target}`,
      dbError
    );
  }
}

/**
 * Records the latest storage error on an already-reserved outbox entry after
 * immediate R2 deletion failed. Best effort: the reservation is already safely
 * committed in D1 for the watchdog cron to retry.
 */
export async function recordPendingAssetDeletionError(
  kind: PendingAssetDeletionKind,
  target: string,
  error?: unknown
): Promise<void> {
  if (!isValidTarget(kind, target)) {
    return;
  }
  const lastError = formatLastError(error);
  try {
    await prisma.pendingAssetDeletion.updateMany({
      where: { kind, target },
      data: { lastError, updatedAt: new Date() },
    });
  } catch (dbError) {
    console.warn(
      `[pendingAssetDeletion] failed to record error on reservation kind=${kind} target=${target}`,
      dbError
    );
  }
}

/**
 * Retries queued private R2 deletions in round-robin order (oldest updatedAt
 * first) so persistently failing items cannot starve newly queued deletions.
 */
export async function flushPendingAssetDeletions(options?: {
  limit?: number;
}): Promise<FlushPendingAssetDeletionsResult> {
  const rawLimit = options?.limit ?? DEFAULT_FLUSH_LIMIT;
  const limit = Number.isFinite(rawLimit)
    ? Math.min(MAX_FLUSH_LIMIT, Math.max(1, Math.trunc(rawLimit)))
    : DEFAULT_FLUSH_LIMIT;

  const rows = await prisma.pendingAssetDeletion.findMany({
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: limit,
  });

  const result: FlushPendingAssetDeletionsResult = {
    scanned: rows.length,
    deleted: 0,
    failed: 0,
    skipped: 0,
  };

  for (const row of rows) {
    if (!isValidTarget(row.kind, row.target)) {
      console.error(
        `[ALERT][pending_asset_deletion_invalid_entry] id=${row.id} kind=${row.kind} target=${row.target}`
      );
      try {
        await prisma.pendingAssetDeletion.deleteMany({ where: { id: row.id } });
      } catch (cleanupError) {
        console.error(
          `[ALERT][pending_asset_deletion_invalid_cleanup_failed] id=${row.id}`,
          cleanupError
        );
      }
      result.skipped += 1;
      continue;
    }

    try {
      if (await isStillReferenced(row.kind, row.target)) {
        console.error(
          `[ALERT][pending_asset_deletion_skipped_live_asset] id=${row.id} kind=${row.kind} target=${row.target}`
        );
        await prisma.pendingAssetDeletion.deleteMany({ where: { id: row.id } });
        result.skipped += 1;
        continue;
      }

      if (row.kind === "uploaded_image") {
        await bookAssetStorage.deleteUploadedImage(row.target);
      } else {
        await bookAssetStorage.deleteBookAssets(row.target);
      }

      await prisma.pendingAssetDeletion.deleteMany({ where: { id: row.id } });
      result.deleted += 1;
    } catch (error) {
      result.failed += 1;
      const nextAttempts = row.attempts + 1;
      console.error(
        `[ALERT][pending_asset_deletion_retry_failed] id=${row.id} kind=${row.kind} target=${row.target} attempts=${nextAttempts}`,
        error
      );
      try {
        await prisma.pendingAssetDeletion.updateMany({
          where: { id: row.id },
          data: {
            attempts: { increment: 1 },
            lastError: formatLastError(error),
            updatedAt: new Date(),
          },
        });
      } catch (updateError) {
        console.error(
          `[ALERT][pending_asset_deletion_update_failed] id=${row.id} kind=${row.kind} target=${row.target}`,
          updateError
        );
      }
    }
  }

  if (result.failed > 0) {
    console.error(
      `[ALERT][pending_asset_deletion_unresolved] scanned=${result.scanned} deleted=${result.deleted} failed=${result.failed} skipped=${result.skipped}`
    );
  }

  return result;
}
