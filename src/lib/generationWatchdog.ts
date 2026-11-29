import { prisma } from "./prisma";
import {
  GENERATION_REQUEUE_AFTER_MS,
  LIVENESS_BOOK_SELECT,
} from "./generationLiveness";
import { recoverStalledGeneration } from "./generationRecovery";
import { recoverStalePendingShelfPackPayments } from "./pendingShelfPackSweep";

// Review 2026-09-02, I-1: before this sweep, a paid book whose queue chain was
// lost was only failed/refunded if its owner happened to reopen /generate.
// Runs every 10 minutes and applies the same rules as the status route
// (generationLiveness.ts): re-enqueue once when the book and the whole queue
// are idle, fail + refund only if that recovery produced no progress. Books
// waiting behind other books are never touched. Also sweeps stale pending ¥0
// shelf-pack seat claims (RR-06) so crashed redemptions release their seat in
// ~15-25 minutes instead of waiting for the daily refund sweep.

const DEFAULT_SCAN_LIMIT = 100;

export interface GenerationWatchdogResult {
  scanned: number;
  requeued: number;
  failed: number;
  pendingSeatsReturned: number;
  pendingSeatsFailed: number;
}

export async function runGenerationWatchdog(
  options: { limit?: number; now?: number } = {}
): Promise<GenerationWatchdogResult> {
  const now = options.now ?? Date.now();
  const since = new Date(now - GENERATION_REQUEUE_AFTER_MS);
  const candidates = await prisma.book.findMany({
    where: {
      status: "generating",
      createdAt: { lt: since },
      // Only paid books can be recovered or refunded; anything else would sit
      // in the oldest-first window forever and starve newer lost books.
      payment: { is: { status: "paid" } },
      OR: [
        { generationHeartbeatAt: null },
        { generationHeartbeatAt: { lt: since } },
      ],
    },
    select: LIVENESS_BOOK_SELECT,
    orderBy: { createdAt: "asc" },
    take: options.limit ?? DEFAULT_SCAN_LIMIT,
  });

  const result: GenerationWatchdogResult = {
    scanned: candidates.length,
    requeued: 0,
    failed: 0,
    pendingSeatsReturned: 0,
    pendingSeatsFailed: 0,
  };

  for (const book of candidates) {
    try {
      const outcome = await recoverStalledGeneration(book.id, now);
      if (outcome === "requeued") result.requeued += 1;
      if (outcome === "failed") result.failed += 1;
    } catch (error) {
      console.error(`[ALERT][generation_watchdog] bookId=${book.id}`, error);
    }
  }

  try {
    const pendingSeats = await recoverStalePendingShelfPackPayments({
      limit: options.limit,
      now,
    });
    result.pendingSeatsReturned = pendingSeats.refunded;
    result.pendingSeatsFailed = pendingSeats.stillFailed;
  } catch (error) {
    result.pendingSeatsFailed += 1;
    console.error("[ALERT][generation_watchdog] pending shelf-pack sweep failed", error);
  }

  const line = `[GENERATION_WATCHDOG] scanned=${result.scanned} requeued=${result.requeued} failed=${result.failed} pendingSeatsReturned=${result.pendingSeatsReturned} pendingSeatsFailed=${result.pendingSeatsFailed}`;
  // Routine summary: info when nothing happened, warn when books or seats were acted on or failed.
  if (
    result.requeued > 0 ||
    result.failed > 0 ||
    result.pendingSeatsReturned > 0 ||
    result.pendingSeatsFailed > 0
  ) {
    console.warn(line);
  } else {
    console.info(line);
  }
  return result;
}
