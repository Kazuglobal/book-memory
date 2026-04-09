import { prisma } from "./prisma";
import { getStripe } from "./stripe";

export async function handleGenerationFailure(
  paymentId: string
): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
  });

  if (!payment || payment.status !== "paid") return;

  await prisma.payment.update({
    where: { id: paymentId },
    data: { status: "paid_generation_failed" },
  });

  if (payment.stripePaymentIntent) {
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
