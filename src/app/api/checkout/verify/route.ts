import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import { shouldProcessWebhook } from "@/lib/checkout";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("session_id");

    if (!sessionId) {
      return NextResponse.json(
        { success: false, error: "session_id is required" },
        { status: 400 }
      );
    }

    const payment = await prisma.payment.findUnique({
      where: { stripeSessionId: sessionId },
    });

    if (!payment) {
      return NextResponse.json(
        { success: false, error: "Payment not found" },
        { status: 404 }
      );
    }

    // Already processed or still linking the generated book
    if (payment.status === "paid") {
      if (payment.bookId) {
        return NextResponse.json({
          success: true,
          data: { status: "paid", bookId: payment.bookId },
        });
      }

      return NextResponse.json({
        success: true,
        data: { status: "processing", paymentId: payment.id },
      });
    }

    // Check with Stripe directly (fallback for delayed webhook)
    if (shouldProcessWebhook(payment.status)) {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ["payment_intent"],
      });

      if (session.payment_status === "paid") {
        // Webhook hasn't arrived yet — trigger book generation as fallback.
        // processPaymentAndGenerateBook is idempotent: only one invocation
        // proceeds when status is still "pending".
        const stripePaymentIntentId =
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : (session.payment_intent as { id: string } | null)?.id ?? null;

        const bookId = await processPaymentAndGenerateBook({
          paymentId: payment.id,
          stripePaymentIntentId,
          interviewId: payment.interviewId,
          illustrationStyle: payment.illustrationStyle,
          plan: payment.plan,
          pageCount: payment.pageCount,
          type: (payment.type as "initial" | "regenerate" | null) ?? "initial",
          sourceBookId: payment.sourceBookId,
        });

        if (bookId) {
          return NextResponse.json({
            success: true,
            data: { status: "paid", bookId },
          });
        }

        return NextResponse.json({
          success: true,
          data: { status: "processing", paymentId: payment.id },
        });
      }
    }

    return NextResponse.json({
      success: true,
      data: { status: payment.status },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
