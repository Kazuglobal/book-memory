import { prisma } from "./prisma";
import { retryRefundForFailedPayment } from "./refund";

// RR-06: When claimShelfPackSeatAndCreatePayment succeeds (consuming a seat via
// D1 trigger Payment_claim_shelf_pack_seat and creating a ¥0 pending Payment)
// but the request crashes before a Book is created, the pending row blocks the
// participant's interview and leaks the seat. Sweeping rows older than 15 min
// transitions them through paid_generation_failed -> refunded via the existing
// retryRefundForFailedPayment path so both D1 triggers and non-D1 transactions
// atomically return the seat.
export const STALE_PENDING_SHELF_PACK_MS = 15 * 60 * 1000;
const DEFAULT_SCAN_LIMIT = 100;

export interface PendingShelfPackSweepResult {
  scanned: number;
  refunded: number;
  stillFailed: number;
  /** IDs that flipped to paid_generation_failed and failed seat return in this run. */
  failedPaymentIds: string[];
}

export async function recoverStalePendingShelfPackPayments(
  options: { limit?: number; now?: number; retryDelayMs?: number } = {}
): Promise<PendingShelfPackSweepResult> {
  const now = options.now ?? Date.now();
  const limit = options.limit ?? DEFAULT_SCAN_LIMIT;
  const cutoff = new Date(now - STALE_PENDING_SHELF_PACK_MS);

  const candidates = await prisma.payment.findMany({
    where: {
      status: "pending",
      bookId: null,
      shelfPackId: { not: null },
      amountYen: 0,
      createdAt: { lt: cutoff },
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  const result: PendingShelfPackSweepResult = {
    scanned: candidates.length,
    refunded: 0,
    stillFailed: 0,
    failedPaymentIds: [],
  };

  for (const payment of candidates) {
    let flipped = false;
    try {
      // Defensive where constraints ensure a Stripe pending checkout can never
      // be flipped to paid_generation_failed.
      const claimed = await prisma.payment.updateMany({
        where: {
          id: payment.id,
          status: "pending",
          bookId: null,
          shelfPackId: { not: null },
          amountYen: 0,
        },
        data: { status: "paid_generation_failed" },
      });
      if (claimed.count === 0) continue;
      flipped = true;

      const outcome = await retryRefundForFailedPayment(payment.id, {
        retryDelayMs: options.retryDelayMs,
      });
      if (outcome === "refunded") {
        result.refunded += 1;
      } else if (outcome === "still_failed") {
        result.stillFailed += 1;
        result.failedPaymentIds.push(payment.id);
      }
    } catch (error) {
      result.stillFailed += 1;
      if (flipped) {
        result.failedPaymentIds.push(payment.id);
      }
      console.error(
        `[ALERT][pending_shelf_pack_sweep_failed] paymentId=${payment.id}`,
        error
      );
    }
  }

  return result;
}
