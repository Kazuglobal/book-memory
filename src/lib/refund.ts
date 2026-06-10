import { prisma } from "./prisma";
import { getStripe } from "./stripe";

export async function handleGenerationFailure(
  paymentId: string
): Promise<void> {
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

  if (payment?.stripePaymentIntent) {
    try {
      const stripe = getStripe();
      await stripe.refunds.create({
        payment_intent: payment.stripePaymentIntent,
      });
      await prisma.payment.update({
        where: { id: paymentId },
        data: { status: "refunded" },
      });
    } catch (error) {
      console.error(
        `[REFUND] Failed to refund payment ${paymentId}:`,
        error
      );
    }
  }

  console.error(
    `[REFUND] Payment ${paymentId} marked as generation_failed`
  );
}
