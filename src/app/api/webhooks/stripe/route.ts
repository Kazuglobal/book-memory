import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe, getStripeWebhookSecret } from "@/lib/stripe";
import { PRICING_PLANS } from "@/lib/constants";
import { shouldProcessWebhook } from "@/lib/checkout";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";
import type { PricingPlan } from "@/lib/constants";

export async function POST(request: Request) {
  // Read raw body FIRST — can only be read once
  const rawBody = await request.text();
  const sig = request.headers.get("stripe-signature");

  if (!sig) {
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 }
    );
  }

  let event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(
      rawBody,
      sig,
      getStripeWebhookSecret()
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid signature";
    return NextResponse.json(
      { error: `Webhook signature verification failed: ${message}` },
      { status: 400 }
    );
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const metadata = session.metadata;
    const checkoutType = metadata?.type === "regenerate" ? "regenerate" : "initial";

    if (
      !metadata?.illustrationStyle ||
      !metadata?.plan ||
      !metadata?.pageCount ||
      (checkoutType === "initial" && !metadata?.interviewId) ||
      (checkoutType === "regenerate" && !metadata?.bookId)
    ) {
      return NextResponse.json({ received: true });
    }

    const payment = await prisma.payment.findUnique({
      where: { stripeSessionId: session.id },
    });

    if (!payment) {
      return NextResponse.json({ received: true });
    }

    // Idempotency: skip if already processed
    if (!shouldProcessWebhook(payment.status)) {
      return NextResponse.json({ received: true });
    }

    // Validate metadata consistency
    const planKey = metadata.plan as PricingPlan;
    const expectedPageCount = PRICING_PLANS[planKey]?.pages;
    const metadataPageCount = parseInt(metadata.pageCount, 10);

    if (expectedPageCount !== metadataPageCount) {
      console.error(
        `[WEBHOOK] Page count mismatch: metadata=${metadataPageCount}, plan=${expectedPageCount}`
      );
      return NextResponse.json({ received: true }, { status: 400 });
    }

    const stripePaymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id ?? null;

    await processPaymentAndGenerateBook({
      paymentId: payment.id,
      stripePaymentIntentId,
      interviewId: metadata.interviewId ?? payment.interviewId,
      illustrationStyle: metadata.illustrationStyle,
      plan: metadata.plan,
      pageCount: expectedPageCount,
      type: checkoutType,
      sourceBookId: metadata.bookId ?? payment.sourceBookId,
    });
  }

  return NextResponse.json({ received: true });
}
