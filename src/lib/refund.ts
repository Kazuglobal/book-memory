import { prisma } from "./prisma";
import { FREE_PLAN_KEY } from "./constants";
import { getStripe } from "./stripe";
import { returnShelfPackSeat } from "./shelfPack";
import { isD1Runtime } from "./d1Atomic";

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
  /**
   * For partial-book auto-refunds, atomically require refundReviewStatus="none"
   * on the claim update so a concurrent manual denial ("resolved") or hold
   * ("required") can never be bypassed.
   */
  requireUnreviewed?: boolean;
  /** Reports whether this caller won the atomic paid -> paid_generation_failed claim. */
  onClaimResult?: (claimed: boolean) => void;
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
    where: options.requireUnreviewed
      ? { id: paymentId, status: "paid", refundReviewStatus: "none" }
      : { id: paymentId, status: "paid" },
    data: { status: "paid_generation_failed" },
  });

  if (claimed.count === 0) {
    options.onClaimResult?.(false);
    return;
  }
  options.onClaimResult?.(true);

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      plan: true,
      stripePaymentIntent: true,
      amountYen: true,
      shelfPackId: true,
    },
  });

  // 無料2ページ絵本（¥0・Stripe決済なし）は返金対象外。failed へ遷移させて
  // 返金スイープや手動返金アラートに乗らないようにする。
  if (
    payment &&
    payment.plan === FREE_PLAN_KEY &&
    payment.amountYen === 0 &&
    !payment.stripePaymentIntent
  ) {
    await prisma.payment.updateMany({
      where: { id: paymentId, status: "paid_generation_failed" },
      data: { status: "failed" },
    });
    console.info(`[REFUND] Free book payment ${paymentId} marked failed (no charge to refund)`);
    return;
  }

  // 施策5: まとめ払いシート消費（amountYen=0）の失敗は Stripe 返金ではなく、
  // シートをパックへ戻すことが「返金」に相当する。
  if (payment && payment.shelfPackId && payment.amountYen === 0) {
    const outcome = await refundShelfPackSeatPayment(
      paymentId,
      payment.shelfPackId
    );
    if (outcome === "refunded") {
      console.info(
        `[REFUND] Payment ${paymentId} was shelf-pack funded; seat returned to pack ${payment.shelfPackId}`
      );
    }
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
      data: { status: "refunded", refundReviewStatus: "resolved" },
    });
  }

  const line =
    `[REFUND] Payment ${paymentId} marked as generation_failed` +
    (refunded ? " and refunded" : "");
  // Refunded automatically = handled (warn); otherwise an [ALERT] was already
  // logged by the refund path and this line stays at error level.
  if (refunded) {
    console.warn(line);
  } else {
    console.error(line);
  }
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
    select: {
      plan: true,
      status: true,
      stripePaymentIntent: true,
      shelfPackId: true,
      amountYen: true,
    },
  });

  if (!payment || payment.status !== "paid_generation_failed") {
    return "skipped";
  }

  if (
    payment.plan === FREE_PLAN_KEY &&
    payment.amountYen === 0 &&
    !payment.stripePaymentIntent
  ) {
    await prisma.payment.updateMany({
      where: { id: paymentId, status: "paid_generation_failed" },
      data: { status: "failed" },
    });
    return "skipped";
  }

  // まとめ払いシート消費（¥0・stripePaymentIntent なし）は Stripe 返金ではなく
  // シート返却で回収する。この分岐がないと sweep は manual_required 止まりで、
  // シートが失われたまま自動復旧されない（監査P-3）。
  if (payment.shelfPackId && payment.amountYen === 0) {
    const outcome = await refundShelfPackSeatPayment(
      paymentId,
      payment.shelfPackId
    );
    if (outcome === "refunded") {
      console.info(
        `[REFUND] Payment ${paymentId} shelf-pack seat returned by retry sweep`
      );
      return "refunded";
    }
    return outcome === "already_resolved" ? "skipped" : "still_failed";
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
    data: { status: "refunded", refundReviewStatus: "resolved" },
  });

  console.info(`[REFUND] Payment ${paymentId} refunded by retry sweep`);
  return "refunded";
}

type SeatRefundOutcome = "refunded" | "already_resolved" | "failed";

// まとめ払いシート消費の「返金」: paid_generation_failed の claim(updateMany)と
// シート返却を単一トランザクションで行う。片方だけ成功して「シート未返却のまま
// refunded」「二重返却」になる中間状態を排除する(監査P-3)。失敗時は
// paid_generation_failed のまま残り、日次 sweep が再試行する。
async function refundShelfPackSeatPayment(
  paymentId: string,
  shelfPackId: string
): Promise<SeatRefundOutcome> {
  try {
    if (isD1Runtime()) {
      // The D1 Payment_return_shelf_pack_seat trigger decrements the seat in
      // this exact UPDATE statement and aborts it if the seat cannot be returned.
      const claimed = await prisma.payment.updateMany({
        where: { id: paymentId, status: "paid_generation_failed" },
        data: { status: "refunded", refundReviewStatus: "resolved" },
      });
      return claimed.count === 1 ? "refunded" : "already_resolved";
    }

    let claimedCount = 0;
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: "paid_generation_failed" },
        data: { status: "refunded", refundReviewStatus: "resolved" },
      });
      claimedCount = claimed.count;
      if (claimed.count === 1) {
        await returnShelfPackSeat(shelfPackId, tx);
      }
    });
    return claimedCount === 1 ? "refunded" : "already_resolved";
  } catch (error) {
    console.error(
      `[ALERT][refund_failed] Shelf-pack seat return failed for payment ${paymentId} ` +
        `(pack ${shelfPackId}); left in paid_generation_failed for the daily sweep.`,
      error
    );
    return "failed";
  }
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
      // Review 2026-09-02, A-6: a timed-out attempt may have refunded on
      // Stripe's side. The retry then fails with charge_already_refunded —
      // the customer *is* refunded, so record it instead of stranding the
      // payment in paid_generation_failed forever.
      if (isAlreadyRefundedError(error)) {
        console.info(
          `[REFUND] Payment ${paymentId} was already refunded on Stripe; recording as refunded`
        );
        return true;
      }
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

function isAlreadyRefundedError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "charge_already_refunded"
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
