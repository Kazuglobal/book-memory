import { prisma } from "./prisma";
import { FREE_PLAN_KEY } from "./constants";

// Individual partial books require human refund review. Shelf-pack seats retain
// a server-controlled per-pack return limit. Full failures use refund.ts.
export const PARTIAL_REFUND_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
// A shelf pack pays for many different participants, so its limit is higher.
export const PARTIAL_REFUND_LIMIT_PER_PACK = 10;
// Daily sweep alarm: partial refunds created in the last 24h.
export const PARTIAL_REFUND_SPIKE_THRESHOLD = 10;

const REFUNDED_STATUSES = ["refunded", "paid_generation_failed"];

/**
 * True when a shelf-pack seat may be returned automatically within its window.
 * Logs a greppable alert when it holds the refund, so an operator can decide.
 */
export async function isPartialRefundWithinLimit(paymentId: string): Promise<boolean> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { shelfPackId: true, plan: true, amountYen: true },
  });
  if (!payment) return false;

  if (payment.plan === FREE_PLAN_KEY && payment.amountYen === 0) {
    return false;
  }

  // Checkout email is client-selected and cannot identify a repeat payer.
  // Until a trusted payer identity exists, every non-pack partial refund needs
  // human review. Full generation failures use refund.ts directly.
  if (!payment.shelfPackId) {
    console.error(
      `[ALERT][partial_refund_review] paymentId=${paymentId}; automatic refund held for manual review ` +
        `(see docs/operations/refund-recovery-runbook.md)`
    );
    return false;
  }

  const earlier = await prisma.payment.count({
    where: {
      id: { not: paymentId },
      status: { in: REFUNDED_STATUSES },
      createdAt: { gte: new Date(Date.now() - PARTIAL_REFUND_WINDOW_MS) },
      book: { is: { status: "partial" } },
      shelfPackId: payment.shelfPackId,
    },
  });

  const limit = PARTIAL_REFUND_LIMIT_PER_PACK;
  if (earlier < limit) return true;

  console.error(
    `[ALERT][partial_refund_limit] paymentId=${paymentId} earlierPartialRefunds=${earlier} ` +
      `limit=${limit} scope=shelf_pack; automatic refund held for manual review ` +
      `(see docs/operations/refund-recovery-runbook.md)`
  );
  return false;
}
