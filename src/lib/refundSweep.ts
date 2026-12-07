import { prisma } from "./prisma";
import { FREE_PLAN_KEY } from "./constants";
import {
  isPartialRefundWithinLimit,
  PARTIAL_REFUND_SPIKE_THRESHOLD,
} from "./partialRefundPolicy";
import { recoverStalePendingShelfPackPayments } from "./pendingShelfPackSweep";
import {
  handleGenerationFailure,
  retryRefundForFailedPayment,
  type RefundRetryOutcome,
} from "./refund";

// Audit H-3 (Phase 1): a "paid_generation_failed" payment is one where we took
// the customer's money but generation failed AND the automatic refund did not
// complete. Left alone it sits silently as "money taken, no book, no refund".
// This sweep is the recovery queue: it re-attempts every stuck refund and, when
// it cannot clear them all, emits a single greppable alert line so a log-drain
// rule can page an operator. Designed to be run from a daily cron
// (/api/cron/refund-sweep) and is safe to run repeatedly (see
// retryRefundForFailedPayment for idempotency/race notes).

const DEFAULT_SCAN_LIMIT = 200;

// Only recent partial books are swept: the inline refund runs right after
// generation, so a miss is at most a few days old. Older partial books were
// delivered before partial became refundable and must not be refunded en masse.
const PARTIAL_REFUND_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export interface RefundSweepResult {
  partialRefundsIssued: number;
  pendingSeatsReturned: number;
  scanned: number;
  refunded: number;
  stillFailed: number;
  manualRequired: number;
}

export interface RefundSweepOptions {
  // Cap how many stuck payments a single sweep processes (defensive bound so a
  // large backlog can't blow the cron's time budget). Defaults to 200.
  limit?: number;
  // Forwarded to the per-payment refund retry (e.g. 0 in tests).
  retryDelayMs?: number;
}

export async function runRefundSweep(
  options: RefundSweepOptions = {}
): Promise<RefundSweepResult> {
  const limit = options.limit ?? DEFAULT_SCAN_LIMIT;

  // Partial books (some illustrations missing) are refunded right after
  // generation (processPayment.refundPartialBook). Anything still "paid" with
  // refundReviewStatus="none" next to a partial book means triage did not run;
  // evaluate it once now. Already-held ("required") and resolved rows are
  // skipped here so they cannot starve the take:limit window, spam alerts, or
  // bypass a manual hold as earlier refunds age past 30 days.
  const unrefundedPartial = await prisma.payment.findMany({
    where: {
      status: "paid",
      // Free mini-books took no payment: never refund them (branch rule), and
      // only rows nobody has triaged yet (main's RR3-05 review state).
      plan: { not: FREE_PLAN_KEY },
      refundReviewStatus: "none",
      createdAt: { gte: new Date(Date.now() - PARTIAL_REFUND_WINDOW_MS) },
      // A page that really ended without an image, not just a status label.
      book: { is: { status: "partial", pages: { some: { imageStatus: "failed" } } } },
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let partialRefundsIssued = 0;
  for (const payment of unrefundedPartial) {
    try {
      // Held payments stay "paid" for a person to review (partialRefundPolicy)
      // and persist refundReviewStatus="required" on Payment (RR3-05).
      if (!(await isPartialRefundWithinLimit(payment.id))) {
        await prisma.payment.updateMany({
          // Free mini-books are never put under review (see refundPartialBook).
          where: { id: payment.id, status: "paid", plan: { not: FREE_PLAN_KEY }, refundReviewStatus: "none" },
          data: { refundReviewStatus: "required" },
        });
        continue;
      }
      let claimed = true;
      await handleGenerationFailure(payment.id, {
        retryDelayMs: options.retryDelayMs,
        requireUnreviewed: true,
        onClaimResult: (wasClaimed) => {
          claimed = wasClaimed;
        },
      });
      if (claimed) {
        partialRefundsIssued += 1;
      }
    } catch (error) {
      // One bad payment must not stop the rest of the sweep.
      console.error(`[ALERT][partial_refund_failed] sweep paymentId=${payment.id}`, error);
    }
  }

  // Monitoring: an unusual number of partial refunds in a day is worth a look
  // (outage of the image model, or someone farming refunds).
  const partialRefundsLast24h = await prisma.payment.count({
    where: {
      status: { in: ["refunded", "paid_generation_failed"] },
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      book: { is: { status: "partial" } },
    },
  });
  if (partialRefundsLast24h >= PARTIAL_REFUND_SPIKE_THRESHOLD) {
    console.error(
      `[ALERT][partial_refund_spike] ${partialRefundsLast24h} partial refunds in the last 24h ` +
        `(threshold ${PARTIAL_REFUND_SPIKE_THRESHOLD}); check the image model and repeat payers`
    );
  }

  // RR-06: Recover stranded pending ¥0 shelf-pack seat claims BEFORE scanning
  // paid_generation_failed. Guard against query errors so the main sweep still
  // runs, count all failures (including pre-flip errors) into stillFailed, and
  // exclude rows that already failed seat return in this run from a duplicate
  // same-sweep retry.
  let pendingSeats = {
    scanned: 0,
    refunded: 0,
    stillFailed: 0,
    failedPaymentIds: [] as string[],
  };
  try {
    pendingSeats = await recoverStalePendingShelfPackPayments({
      limit,
      retryDelayMs: options.retryDelayMs,
    });
  } catch (error) {
    pendingSeats.stillFailed += 1;
    console.error("[ALERT][pending_shelf_pack_sweep_failed] refund sweep scan failed", error);
  }

  // Filter failedPaymentIds in memory instead of SQL `notIn`: Cloudflare D1 caps
  // bound parameters at 100 and Prisma cannot split negated `notIn` queries (P2029).
  const failedSeatIds = new Set(pendingSeats.failedPaymentIds);
  const stuckCandidates = await prisma.payment.findMany({
    where: { status: "paid_generation_failed" },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit + failedSeatIds.size,
  });
  const stuck =
    failedSeatIds.size > 0
      ? stuckCandidates.filter((p) => !failedSeatIds.has(p.id)).slice(0, limit)
      : stuckCandidates;

  const result: RefundSweepResult = {
    partialRefundsIssued,
    pendingSeatsReturned: pendingSeats.refunded,
    scanned: stuck.length,
    refunded: 0,
    stillFailed: pendingSeats.stillFailed,
    // Held reviews stay visible beyond the three-day automatic retry window and
    // even if the owner later deletes the partial book (RR3-05), while manually
    // resolved reviews are excluded so denied refunds do not loop alerts forever.
    manualRequired: await prisma.payment.count({
      where: {
        status: "paid",
        plan: { not: FREE_PLAN_KEY },
        OR: [
          { refundReviewStatus: "required" },
          {
            refundReviewStatus: { not: "resolved" },
            book: {
              is: {
                status: { in: ["partial", "failed"] },
                pages: { some: { imageStatus: { in: ["failed", "pending"] } } },
              },
            },
          },
        ],
      },
    }),
  };

  for (const payment of stuck) {
    const outcome: RefundRetryOutcome = await retryRefundForFailedPayment(
      payment.id,
      { retryDelayMs: options.retryDelayMs }
    );

    if (outcome === "refunded") {
      result.refunded += 1;
    } else if (outcome === "manual_required") {
      result.manualRequired += 1;
    } else if (outcome === "still_failed") {
      result.stillFailed += 1;
    }
    // "skipped" = resolved between the query and the retry; not counted as stuck.
  }

  const unresolved = result.manualRequired + result.stillFailed;
  if (unresolved > 0) {
    console.error(
      `[ALERT][refund_sweep_unresolved] ${unresolved} payment(s) still need a refund after the sweep ` +
        `(manualRequired=${result.manualRequired}, stillFailed=${result.stillFailed}, ` +
        `refunded=${result.refunded}, pendingSeatsReturned=${result.pendingSeatsReturned}, scanned=${result.scanned}). ` +
        `Run scripts/list-stuck-refunds.mjs and follow docs/operations/refund-recovery-runbook.md.`
    );
  } else {
    console.info(
      `[REFUND_SWEEP] scanned=${result.scanned} refunded=${result.refunded} ` +
        `partialRefundsIssued=${result.partialRefundsIssued} ` +
        `pendingSeatsReturned=${result.pendingSeatsReturned} — backlog clear`
    );
  }

  return result;
}
