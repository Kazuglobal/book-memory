import { prisma } from "./prisma";
import { PRICING_PLANS } from "./constants";
import { generateBookContent } from "./geminiText";
import { generateBookImages } from "./geminiImage";
import { handleGenerationFailure } from "./refund";
import type { TurnData } from "@/types";
import type { IllustrationStyle, PricingPlan } from "./constants";

/**
 * Atomically marks a payment as paid and generates the book.
 * Safe to call from both the Stripe webhook and the verify fallback —
 * the DB update is idempotent (only proceeds when status is "pending").
 *
 * Returns the bookId if a new book was created, or the existing bookId if
 * the payment was already processed.
 */
export async function processPaymentAndGenerateBook(params: {
  paymentId: string;
  stripePaymentIntentId: string | null;
  interviewId: string;
  illustrationStyle: string;
  plan: string;
  pageCount: number;
}): Promise<string | null> {
  const { paymentId, stripePaymentIntentId, interviewId, illustrationStyle, plan, pageCount } =
    params;

  // Atomic idempotency guard: only one caller proceeds past this point
  const updated = await prisma.payment.updateMany({
    where: { id: paymentId, status: "pending" },
    data: {
      status: "paid",
      stripePaymentIntent: stripePaymentIntentId,
    },
  });

  if (updated.count === 0) {
    // Another process already claimed this payment — return existing bookId
    const existing = await prisma.payment.findUnique({ where: { id: paymentId } });
    return existing?.bookId ?? null;
  }

  try {
    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      include: { turns: { orderBy: { turnIndex: "asc" } } },
    });

    if (!interview) {
      await handleGenerationFailure(paymentId);
      return null;
    }

    const turns: TurnData[] = interview.turns.map((t) => ({
      id: t.id,
      turnIndex: t.turnIndex,
      role: t.role as "assistant" | "user",
      content: t.content,
    }));

    const style = illustrationStyle as IllustrationStyle;
    const planKey = plan as PricingPlan;
    const resolvedPageCount = PRICING_PLANS[planKey]?.pages ?? pageCount;

    const bookContent = await generateBookContent(turns, style, resolvedPageCount);

    const book = await prisma.book.create({
      data: {
        interviewId,
        title: bookContent.title,
        illustrationStyle,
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

    await prisma.payment.update({
      where: { id: paymentId },
      data: { bookId: book.id },
    });

    // Fire-and-forget image generation
    generateBookImages(
      book.id,
      bookContent.pages.map((p, i) => ({
        pageIndex: i,
        imagePrompt: p.imagePrompt,
      }))
    ).catch(async () => {
      await handleGenerationFailure(paymentId);
    });

    return book.id;
  } catch (error) {
    console.error("[PROCESS_PAYMENT] Book generation failed:", error);
    await handleGenerationFailure(paymentId);
    return null;
  }
}
