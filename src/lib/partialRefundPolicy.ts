import { prisma } from "./prisma";

// Partial books (some illustrations missing) are refunded automatically, which
// a bad actor could farm by making one page fail on purpose. The refund stays
// automatic for normal use; once the same payer has had several partial refunds
// in a short time, further ones are held for a person to review (the book is
// still delivered, the payment stays "paid"). Genuine failures are refunded
// after review, so the terms say "we check and respond" rather than "never".
export const PARTIAL_REFUND_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const PARTIAL_REFUND_LIMIT_PER_PAYER = 3;
// A shelf pack pays for many different participants, so its limit is higher.
export const PARTIAL_REFUND_LIMIT_PER_PACK = 10;
// Daily sweep alarm: partial refunds created in the last 24h.
export const PARTIAL_REFUND_SPIKE_THRESHOLD = 10;

const REFUNDED_STATUSES = ["refunded", "paid_generation_failed"];

/**
 * True when this payment may be refunded automatically. Counts the payer's
 * (or, for pack seats, the pack's) earlier partial refunds within the window.
 * Logs a greppable alert when it holds the refund, so an operator can decide.
 */
export async function isPartialRefundWithinLimit(paymentId: string): Promise<boolean> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { email: true, shelfPackId: true },
  });
  if (!payment) return true;

  const byPack = Boolean(payment.shelfPackId);
  const earlier = await prisma.payment.count({
    where: {
      id: { not: paymentId },
      status: { in: REFUNDED_STATUSES },
      createdAt: { gte: new Date(Date.now() - PARTIAL_REFUND_WINDOW_MS) },
      book: { is: { status: "partial" } },
      ...(byPack
        ? { shelfPackId: payment.shelfPackId }
        : { email: payment.email, shelfPackId: null }),
    },
  });

  const limit = byPack ? PARTIAL_REFUND_LIMIT_PER_PACK : PARTIAL_REFUND_LIMIT_PER_PAYER;
  if (earlier < limit) return true;

  console.error(
    `[ALERT][partial_refund_limit] paymentId=${paymentId} earlierPartialRefunds=${earlier} ` +
      `limit=${limit} scope=${byPack ? "shelf_pack" : "payer"}; automatic refund held for manual review ` +
      `(see docs/operations/refund-recovery-runbook.md)`
  );
  return false;
}
