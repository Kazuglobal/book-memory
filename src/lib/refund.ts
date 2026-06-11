import { prisma } from "./prisma";
import { getStripe } from "./stripe";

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
    select: { stripePaymentIntent: true },
  });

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
