import { prisma } from "./prisma";
import { getStripe } from "./stripe";
import { returnShelfPackSeat } from "./shelfPack";

// Audit H-3: refund failures must be loud and survivable.
// - "[ALERT][refund_unavailable]" / "[ALERT][refund_failed]" are greppable log
//   lines meant for log-drain alert rules (same convention as
//   "[ALERT][payment_integrity_mismatch]" in paymentIntegrity.ts).
// - Transient Stripe errors are retried before giving up; on final failure the
//   payment stays in "paid_generation_failed" so the daily runbook sweep can
//   find it.
const REFUND_MAX_ATTEMPTS = 3;
const DEFAULT_RETRY_DELAY_MS = 1000;

interface RefundOptions {
  retryDelayMs?: number;
}

export async function handleGenerationFailure(
  paymentId: string,
  options: RefundOptions = {}
): Promise<void> {
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  // Atomic claim: only the caller that flips "paid" -> "paid_generation_failed"
  // proceeds to issue a refund. Without this, the stale-generation watchdog and
  // the in-flight generation's own failure handler could race and double-refund.
  const claimed = await prisma.payment.updateMany({
    where: { id: paymentId, status: "paid" },
    data: { status: "paid_generation_failed" },
  });

  if (claimed.count === 0) return;

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { stripePaymentIntent: true, amountYen: true, shelfPackId: true },
  });

  // 施策5: まとめ払いシート消費（amountYen=0）の失敗は Stripe 返金ではなく、
  // シートをパックへ戻すことが「返金」に相当する。
  if (payment && payment.shelfPackId && payment.amountYen === 0) {
    await returnShelfPackSeat(payment.shelfPackId);
    await prisma.payment.update({
      where: { id: paymentId },
      data: { status: "refunded" },
    });
    console.error(
      `[REFUND] Payment ${paymentId} was shelf-pack funded; seat returned to pack ${payment.shelfPackId}`
    );
    return;
  }

  if (!payment?.stripePaymentIntent) {
    console.error(
      `[ALERT][refund_unavailable] Payment ${paymentId} has no Stripe payment_intent on record; ` +
        `automatic refund is impossible. Manual refund required (status=paid_generation_failed).`
    );
    return;
  }

  const refunded = await refundWithRetry(
    paymentId,
    payment.stripePaymentIntent,
    retryDelayMs
  );

  if (refunded) {
    await prisma.payment.update({
      where: { id: paymentId },
      data: { status: "refunded" },
    });
  }

  console.error(
    `[REFUND] Payment ${paymentId} marked as generation_failed` +
      (refunded ? " and refunded" : "")
  );
}

// Outcome of retrying a refund for a payment that is ALREADY stuck in
// "paid_generation_failed" (i.e. the initial automatic refund never succeeded).
// Consumed by the daily refund sweep (refundSweep.ts) and the ops script.
export type RefundRetryOutcome =
  | "refunded" // refund issued, status flipped to "refunded"
  | "still_failed" // Stripe still rejected the refund after retries
  | "manual_required" // no stripePaymentIntent on record — needs dashboard refund
  | "skipped"; // not in paid_generation_failed (already resolved / unknown id)

/**
 * Retries the refund for a payment left in "paid_generation_failed" — the
 * recovery path for refunds that the in-flight failure handler could not
 * complete (transient Stripe outage, etc.).
 *
 * Idempotent and race-tolerant: only flips to "refunded" after Stripe confirms
 * the refund. A concurrent retry that loses the race gets Stripe's
 * already-refunded rejection (caught) and reports "still_failed" without
 * double-refunding. Status is never moved out of "paid_generation_failed"
 * unless the refund actually succeeded, so an unresolved payment stays visible
 * to the next sweep.
 */
export async function retryRefundForFailedPayment(
  paymentId: string,
  options: RefundOptions = {}
): Promise<RefundRetryOutcome> {
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { status: true, stripePaymentIntent: true },
  });

  if (!payment || payment.status !== "paid_generation_failed") {
    return "skipped";
  }

  if (!payment.stripePaymentIntent) {
    console.error(
      `[ALERT][refund_unavailable] Payment ${paymentId} is stuck in paid_generation_failed ` +
        `with no Stripe payment_intent on record; automatic refund is impossible. Manual refund required.`
    );
    return "manual_required";
  }

  const refunded = await refundWithRetry(
    paymentId,
    payment.stripePaymentIntent,
    retryDelayMs
  );

  if (!refunded) {
    return "still_failed";
  }

  await prisma.payment.update({
    where: { id: paymentId },
    data: { status: "refunded" },
  });

  console.error(`[REFUND] Payment ${paymentId} refunded by retry sweep`);
  return "refunded";
}

async function refundWithRetry(
  paymentId: string,
  paymentIntent: string,
  retryDelayMs: number
): Promise<boolean> {
  const stripe = getStripe();

  for (let attempt = 1; attempt <= REFUND_MAX_ATTEMPTS; attempt += 1) {
    try {
      await stripe.refunds.create({ payment_intent: paymentIntent });
      return true;
    } catch (error) {
      if (attempt === REFUND_MAX_ATTEMPTS) {
        console.error(
          `[ALERT][refund_failed] Payment ${paymentId} refund failed after ` +
            `${REFUND_MAX_ATTEMPTS} attempts; left in paid_generation_failed for the ` +
            `daily sweep. Manual refund required.`,
          error
        );
        return false;
      }
      console.error(
        `[REFUND] Refund attempt ${attempt}/${REFUND_MAX_ATTEMPTS} failed for payment ${paymentId}; retrying`,
        error
      );
      if (retryDelayMs > 0) {
        await sleep(retryDelayMs * attempt);
      }
    }
  }

  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
