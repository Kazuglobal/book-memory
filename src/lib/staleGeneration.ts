import { prisma } from "./prisma";
import { handleGenerationFailure } from "./refund";
import type { LivenessBook } from "./generationLiveness";

export { STALE_GENERATION_TIMEOUT_MS } from "./generationLiveness";

/**
 * Fail + refund a book the liveness rules (generationLiveness.ts) judged dead:
 * its queue chain was lost and the single recovery re-enqueue produced no
 * heartbeat either.
 *
 * The claim is a compare-and-set on the liveness columns read by the caller,
 * so a heartbeat or re-enqueue that lands after the decision wins over the
 * watchdog, and concurrent pollers/cron runs refund at most once.
 *
 * Returns true if this call claimed and failed the book.
 */
export async function failStalledGeneration(book: LivenessBook): Promise<boolean> {
  if (book.status !== "generating") return false;

  const claimed = await prisma.book.updateMany({
    where: {
      id: book.id,
      status: "generating",
      generationHeartbeatAt: book.generationHeartbeatAt ?? null,
      generationRequeuedAt: book.generationRequeuedAt ?? null,
    },
    data: { status: "failed" },
  });

  if (claimed.count === 0) {
    // A heartbeat, a re-enqueue, or another caller got there first.
    return false;
  }

  console.error(
    `[STALE_GENERATION] bookId=${book.id} generation queue chain lost and recovery produced no progress; marking failed and refunding.`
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
