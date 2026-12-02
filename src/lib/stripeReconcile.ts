import { prisma } from "./prisma";
import { getStripe } from "./stripe";

// Audit (Phase 2): weekly reconciliation of our Payment.status against Stripe's
// actual refund state. Catches drift that the webhook/verify/refund paths can't:
//   - an operator refunds a charge directly in the Stripe dashboard (e.g. the
//     manual step in refund-recovery-runbook.md) and our DB never learns of it
//   - we recorded a refund that Stripe doesn't actually show (a refund we think
//     succeeded but didn't — the customer is still owed money)
//
// Self-heals only the unambiguously-safe direction (Stripe shows a full refund,
// our DB doesn't -> mark refunded). Everything else is alerted for a human.

const DEFAULT_WINDOW_DAYS = 30;
const DEFAULT_SCAN_LIMIT = 300;

// Statuses worth checking: money was captured, so a refund (ours or a manual
// dashboard one) is possible. "pending"/"failed" never captured funds.
const RECONCILABLE_STATUSES = [
  "paid",
  "paid_generation_failed",
  "paid_integrity_mismatch",
  "refunded",
];

export interface StripeReconcileResult {
  scanned: number;
  healed: number; // DB advanced to "refunded" to match a real Stripe refund
  mismatches: number; // discrepancies that need human review
  errors: number; // Stripe lookups that failed
}

export interface StripeReconcileOptions {
  windowDays?: number;
  limit?: number;
}

function isChargeFullyRefunded(latestCharge: unknown): boolean {
  return (
    typeof latestCharge === "object" &&
    latestCharge !== null &&
    "refunded" in latestCharge &&
    Boolean((latestCharge as { refunded?: unknown }).refunded)
  );
}

export async function runStripeReconciliation(
  options: StripeReconcileOptions = {}
): Promise<StripeReconcileResult> {
  const windowDays = options.windowDays ?? DEFAULT_WINDOW_DAYS;
  const limit = options.limit ?? DEFAULT_SCAN_LIMIT;
  const since = new Date(Date.now() - windowDays * 86_400_000);
  const stripe = getStripe();

  const payments = await prisma.payment.findMany({
    where: {
      createdAt: { gte: since },
      stripePaymentIntent: { not: null },
      status: { in: RECONCILABLE_STATUSES },
    },
    select: { id: true, status: true, stripePaymentIntent: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  const result: StripeReconcileResult = {
    scanned: payments.length,
    healed: 0,
    mismatches: 0,
    errors: 0,
  };

  for (const payment of payments) {
    const paymentIntent = payment.stripePaymentIntent;
    if (!paymentIntent) continue;

    try {
      const intent = await stripe.paymentIntents.retrieve(paymentIntent, {
        expand: ["latest_charge"],
      });
      const fullyRefunded = isChargeFullyRefunded(intent.latest_charge);
      const dbRefunded = payment.status === "refunded";

      if (dbRefunded && !fullyRefunded) {
        // We think we refunded; Stripe disagrees. The customer may still be owed
        // money — never auto-reverse, always escalate.
        console.error(
          `[ALERT][stripe_reconcile_mismatch] paymentId=${payment.id} db=refunded stripe=not_refunded action=manual_review`
        );
        result.mismatches += 1;
      } else if (!dbRefunded && fullyRefunded) {
        // Stripe shows a full refund our DB never recorded. Make our state match
        // reality. Atomic claim (where status = current) avoids racing the
        // refund sweep / a late webhook.
        const claimed = await prisma.payment.updateMany({
          where: { id: payment.id, status: payment.status },
          data: { status: "refunded", refundReviewStatus: "resolved" },
        });
        if (claimed.count > 0) {
          console.warn(
            `[RECONCILE] paymentId=${payment.id} ${payment.status} -> refunded (Stripe shows full refund)`
          );
          result.healed += 1;
        }
      }
      // else: DB and Stripe agree — nothing to do.
    } catch (error) {
      console.error(
        `[ALERT][stripe_reconcile_error] paymentId=${payment.id} Stripe lookup failed`,
        error
      );
      result.errors += 1;
    }
  }

  if (result.mismatches > 0 || result.errors > 0) {
    console.error(
      `[ALERT][stripe_reconcile_unresolved] mismatches=${result.mismatches} errors=${result.errors} ` +
        `healed=${result.healed} scanned=${result.scanned}. See docs/operations/refund-recovery-runbook.md.`
    );
  } else {
    console.info(
      `[RECONCILE] scanned=${result.scanned} healed=${result.healed} — Payment state consistent with Stripe`
    );
  }

  return result;
}
