import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe, getStripeWebhookSecret } from "@/lib/stripe";
import { PRICING_PLANS } from "@/lib/constants";
import { shouldProcessWebhook } from "@/lib/checkout";
import { generateBookContent } from "@/lib/geminiText";
import { generateBookImages } from "@/lib/geminiImage";
import { handleGenerationFailure } from "@/lib/refund";
import type { TurnData } from "@/types";
import type { IllustrationStyle, PricingPlan } from "@/lib/constants";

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

    if (!metadata?.interviewId || !metadata?.illustrationStyle || !metadata?.plan || !metadata?.pageCount) {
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

    // Update payment status
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: "paid",
        stripePaymentIntent:
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : session.payment_intent?.id ?? null,
      },
    });

    // Trigger book generation
    try {
      const interview = await prisma.interview.findUnique({
        where: { id: metadata.interviewId },
        include: { turns: { orderBy: { turnIndex: "asc" } } },
      });

      if (!interview) {
        await handleGenerationFailure(payment.id);
        return NextResponse.json({ received: true });
      }

      const turns: TurnData[] = interview.turns.map((t) => ({
        id: t.id,
        turnIndex: t.turnIndex,
        role: t.role as "assistant" | "user",
        content: t.content,
      }));

      const style = metadata.illustrationStyle as IllustrationStyle;
      const pageCount = expectedPageCount;

      const bookContent = await generateBookContent(turns, style, pageCount);

      const book = await prisma.book.create({
        data: {
          interviewId: metadata.interviewId,
          title: bookContent.title,
          illustrationStyle: metadata.illustrationStyle,
          status: "generating",
          pages: {
            create: bookContent.pages.map((page, index) => ({
              pageIndex: index,
              text: page.text,
              narration: page.narration,
              imageStatus: "pending",
            })),
          },
        },
        include: { pages: true },
      });

      // Link payment to book
      await prisma.payment.update({
        where: { id: payment.id },
        data: { bookId: book.id },
      });

      // Fire-and-forget image generation with failure handling
      generateBookImages(
        book.id,
        bookContent.pages.map((p, i) => ({
          pageIndex: i,
          imagePrompt: p.imagePrompt,
        }))
      ).catch(async () => {
        await handleGenerationFailure(payment.id);
      });
    } catch (error) {
      console.error("[WEBHOOK] Book generation failed:", error);
      await handleGenerationFailure(payment.id);
    }
  }

  return NextResponse.json({ received: true });
}
