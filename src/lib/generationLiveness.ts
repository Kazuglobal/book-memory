import { prisma } from "./prisma";

/**
 * Liveness rules for paid-book generation on the Cloudflare Queue
 * (review 2026-09-02, I-1 / I-2 / I-3).
 *
 * Signals come ONLY from Book.generationHeartbeatAt, which nothing but the
 * generation pipeline writes (delivery start, each page image, chunk hand-off,
 * finalize). Book.updatedAt is deliberately not used: title edits, share
 * toggles and cover writes move it and would make an idle queue look busy.
 *
 * The consumer runs with max_concurrency=1, so a book whose next chunk waits
 * behind other books does not heartbeat at all. A book is therefore only
 * considered stalled when BOTH its own last signal AND the most recent
 * heartbeat anywhere in the queue are old. A book that has never been
 * processed (heartbeat NULL) does not count as queue activity, so a broken
 * consumer cannot be masked by a steady stream of new purchases.
 *
 * Per stall episode the book is re-enqueued exactly once (and at most
 * GENERATION_MAX_REQUEUES times in total); only if that recovery produces no
 * heartbeat within REQUEUE_GRACE does the watchdog fail and refund it. A live
 * delivery keeps a one-minute keepalive running (startGenerationKeepalive).
 */

/** Re-enqueue once the book and the whole queue have been idle this long. */
export const GENERATION_REQUEUE_AFTER_MS = 5 * 60 * 1000;
/** Time a re-enqueued chain gets to produce a heartbeat before we give up. */
export const GENERATION_REQUEUE_GRACE_MS = 7 * 60 * 1000;
/**
 * Re-enqueues allowed per book in total. A book whose delivery kills the
 * Worker (CPU/memory limit) never reaches forceFailure and is dead-lettered;
 * without a cap every new stall episode would re-enqueue it forever.
 */
export const GENERATION_MAX_REQUEUES = 3;
/** Minimum own-idle time before a book can be failed + refunded. */
export const STALE_GENERATION_TIMEOUT_MS = 12 * 60 * 1000;

export type LivenessBook = {
  id: string;
  status: string;
  createdAt: Date;
  generationHeartbeatAt?: Date | null;
  generationRequeuedAt?: Date | null;
  generationRequeueCount?: number | null;
};

export type StalledAction = "none" | "requeue" | "fail";

export const LIVENESS_BOOK_SELECT = {
  id: true,
  status: true,
  createdAt: true,
  generationHeartbeatAt: true,
  generationRequeuedAt: true,
  generationRequeueCount: true,
} as const;

function toMs(value: Date | string | null | undefined): number {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/** Last sign of life for this book: its heartbeat, or its creation. */
export function lastSignalMs(book: LivenessBook): number {
  return Math.max(toMs(book.generationHeartbeatAt), toMs(book.createdAt));
}

/** Most recent generation heartbeat anywhere in the queue (0 if none). */
async function latestQueueHeartbeatMs(): Promise<number> {
  const latest = await prisma.book.findFirst({
    where: { generationHeartbeatAt: { not: null } },
    orderBy: { generationHeartbeatAt: "desc" },
    select: { generationHeartbeatAt: true },
  });
  return toMs(latest?.generationHeartbeatAt);
}

/**
 * Decide what the watchdog should do with a still-generating book.
 * Pure apart from one read of the queue-wide heartbeat.
 */
export async function decideStalledAction(
  book: LivenessBook,
  now: number = Date.now()
): Promise<StalledAction> {
  if (book.status !== "generating") return "none";

  const ownIdle = now - lastSignalMs(book);
  if (ownIdle < GENERATION_REQUEUE_AFTER_MS) return "none";

  const queueIdle = now - (await latestQueueHeartbeatMs());
  if (queueIdle < GENERATION_REQUEUE_AFTER_MS) {
    // The queue is working through other books; this one is waiting its turn.
    return "none";
  }

  const requeuedAt = toMs(book.generationRequeuedAt);
  const requeuedThisEpisode = requeuedAt > 0 && requeuedAt >= lastSignalMs(book);
  if (!requeuedThisEpisode) {
    if ((book.generationRequeueCount ?? 0) < GENERATION_MAX_REQUEUES) return "requeue";
    // Recovery budget exhausted: give up once the book has been idle long enough.
    return ownIdle >= STALE_GENERATION_TIMEOUT_MS ? "fail" : "none";
  }

  if (
    now - requeuedAt >= GENERATION_REQUEUE_GRACE_MS &&
    queueIdle >= GENERATION_REQUEUE_GRACE_MS &&
    ownIdle >= STALE_GENERATION_TIMEOUT_MS
  ) {
    return "fail";
  }
  return "none";
}

/**
 * Compare-and-set claim of the single re-enqueue allowed per stall episode.
 * Only the caller that moves generationRequeuedAt from the value it read may
 * enqueue, so concurrent status polls / verify polls / cron runs create at
 * most one recovery chain. It does not touch the heartbeat, so a recovery that
 * never runs still lets the watchdog fail + refund the book.
 */
export async function claimGenerationRequeue(book: LivenessBook): Promise<boolean> {
  const result = await prisma.book.updateMany({
    where: {
      id: book.id,
      status: "generating",
      generationRequeuedAt: book.generationRequeuedAt ?? null,
      generationHeartbeatAt: book.generationHeartbeatAt ?? null,
    },
    data: {
      generationRequeuedAt: new Date(),
      generationRequeueCount: { increment: 1 },
    },
  });
  return result.count === 1;
}

/**
 * Record generation progress. `finished` also stamps books that have just left
 * "generating" so the gap between one book finishing and the next queued
 * chunk starting never looks like an idle queue.
 */
export async function touchGenerationHeartbeat(
  bookId: string,
  options: { finished?: boolean } = {}
): Promise<void> {
  // Some unit-test Prisma mocks omit updateMany; production clients have it.
  if (typeof prisma.book.updateMany !== "function") return;
  await prisma.book.updateMany({
    where: options.finished ? { id: bookId } : { id: bookId, status: "generating" },
    data: { generationHeartbeatAt: new Date() },
  });
}

/** Interval of the in-delivery keepalive; far below GENERATION_REQUEUE_AFTER_MS. */
export const GENERATION_KEEPALIVE_INTERVAL_MS = 60 * 1000;

/**
 * Heartbeat now, then every minute until the returned stop() is called.
 * A single Gemini text call can take several minutes (timeout + retries), so a
 * live delivery must keep signalling or the watchdog would requeue/refund it.
 * A killed isolate stops the timer, which is exactly the "lost" signal we want.
 */
export async function startGenerationKeepalive(bookId: string): Promise<() => void> {
  await touchGenerationHeartbeat(bookId);
  const timer = setInterval(() => {
    touchGenerationHeartbeat(bookId).catch((error: unknown) => {
      console.error(`[generationLiveness] keepalive failed for bookId=${bookId}`, error);
    });
  }, GENERATION_KEEPALIVE_INTERVAL_MS);
  return () => clearInterval(timer);
}
