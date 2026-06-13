import { prisma } from "./prisma";
import { retryRefundForFailedPayment, type RefundRetryOutcome } from "./refund";

// Audit H-3 (Phase 1): a "paid_generation_failed" payment is one where we took
// the customer's money but generation failed AND the automatic refund did not
// complete. Left alone it sits silently as "money taken, no book, no refund".
// This sweep is the recovery queue: it re-attempts every stuck refund and, when
// it cannot clear them all, emits a single greppable alert line so a log-drain
// rule can page an operator. Designed to be run from a daily cron
// (/api/cron/refund-sweep) and is safe to run repeatedly (see
// retryRefundForFailedPayment for idempotency/race notes).

const DEFAULT_SCAN_LIMIT = 200;

export interface RefundSweepResult {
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

  const stuck = await prisma.payment.findMany({
    where: { status: "paid_generation_failed" },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  const result: RefundSweepResult = {
    scanned: stuck.length,
    refunded: 0,
    stillFailed: 0,
    manualRequired: 0,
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
        `refunded=${result.refunded}, scanned=${result.scanned}). ` +
        `Run scripts/list-stuck-refunds.mjs and follow docs/operations/refund-recovery-runbook.md.`
    );
  } else {
    console.error(
      `[REFUND_SWEEP] scanned=${result.scanned} refunded=${result.refunded} — backlog clear`
    );
  }

  return result;
}
