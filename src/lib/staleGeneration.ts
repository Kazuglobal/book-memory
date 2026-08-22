import { prisma } from "./prisma";
import { handleGenerationFailure } from "./refund";

// The routes that kick off generation cap background work at maxDuration=600s
// (see api/checkout/verify, api/webhooks/stripe). A book still "generating"
// well beyond that has almost certainly had its background `after()` work
// killed mid-flight — without ever reaching the try/catch that would mark it
// failed and trigger a refund. This margin (12 min = 720s) sits above that
// ceiling so legitimately-running generations are never misclassified as
// stale. Queue jobs refresh Book.updatedAt between bounded image chunks, so
// active deliveries are measured from their latest heartbeat.
export const STALE_GENERATION_TIMEOUT_MS = 12 * 60 * 1000;

type StaleGenerationCandidate = {
  id: string;
  status: string;
  createdAt: Date;
  updatedAt?: Date;
};

/**
 * Detects a book stuck in "generating" past the safety threshold, atomically
 * claims it (so concurrent pollers / a late-finishing generation can't race),
 * and routes it through the existing failure + refund path.
 *
 * Returns true if this call claimed and failed the book — callers should treat
 * its status as "failed" from this point on.
 */
export async function failStaleGenerationIfNeeded(
  book: StaleGenerationCandidate
): Promise<boolean> {
  if (book.status !== "generating") {
    return false;
  }

  const elapsedMs = Date.now() - (book.updatedAt ?? book.createdAt).getTime();
  if (elapsedMs < STALE_GENERATION_TIMEOUT_MS) {
    return false;
  }

  const claimed = await prisma.book.updateMany({
    where: { id: book.id, status: "generating" },
    data: { status: "failed" },
  });

  if (claimed.count === 0) {
    // Someone else (another poller, or the generation itself) already moved
    // it out of "generating" first.
    return false;
  }

  console.error(
    `[STALE_GENERATION] bookId=${book.id} stuck in "generating" for ${Math.round(
      elapsedMs / 1000
    )}s; marking failed and refunding.`
  );

  const payment = await prisma.payment.findUnique({
    where: { bookId: book.id },
    select: { id: true },
  });

  if (payment) {
    await handleGenerationFailure(payment.id);
  }

  return true;
}
