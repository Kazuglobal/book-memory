import { prisma } from "./prisma";

// Stripe re-delivers `checkout.session.completed` webhooks with backoff for up to
// ~3 days. Give the webhook path this long to resolve a still-pending payment
// before the polled verify path force-resolves an integrity mismatch to a
// terminal status — so captured funds are never stranded in "pending" forever
// while still leaving the normal webhook-retry path the first chance to recover.
export const PENDING_INTEGRITY_GRACE_MS = 15 * 60 * 1000;

/**
 * Emits a single stable, greppable line for log-based monitoring / alerting when
 * a captured payment cannot be matched to its Stripe session. Funds are captured
 * but no book was produced, so this always requires a manual refund / review.
 */
export function alertPaymentIntegrityMismatch(params: {
  paymentId: string;
  reason: string;
  source: "webhook" | "verify";
}): void {
  console.error(
    `[ALERT][payment_integrity_mismatch] paymentId=${params.paymentId} reason=${params.reason} source=${params.source} action=manual_refund_review`
  );
}

/**
 * When the verify path detects an integrity mismatch on a still-pending payment,
 * the payment is left pending while the webhook retry window is open. Once the
 * grace period elapses the payment would otherwise stay pending indefinitely
 * (money captured, no book, no refund), so this transitions it to the terminal
 * `paid_integrity_mismatch` status and alerts.
 *
 * The transition is claimed atomically (`updateMany ... where status = 'pending'`)
 * so a late webhook or a concurrent poller cannot double-process it. Returns true
 * only if this call performed the transition.
 */
export async function resolveStalePendingIntegrityMismatch(params: {
  paymentId: string;
  createdAt: Date;
  reason: string;
}): Promise<boolean> {
  const elapsedMs = Date.now() - params.createdAt.getTime();
  if (elapsedMs < PENDING_INTEGRITY_GRACE_MS) {
    return false;
  }

  const claimed = await prisma.payment.updateMany({
    where: { id: params.paymentId, status: "pending" },
    data: { status: "paid_integrity_mismatch" },
  });

  if (claimed.count === 0) {
    // Another path (a late webhook, or a concurrent verify poll) already moved
    // it out of "pending" first.
    return false;
  }

  alertPaymentIntegrityMismatch({
    paymentId: params.paymentId,
    reason: params.reason,
    source: "verify",
  });
  return true;
}
