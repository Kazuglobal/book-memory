import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  clearCheckoutClaimCookie,
  createBookOwnerCookie,
  readCheckoutClaimCookie,
} from "@/lib/bookOwnership";
import { getStripe } from "@/lib/stripe";
import {
  shouldProcessWebhook,
  assertPaymentMatchesStripeSession,
} from "@/lib/checkout";
import { isValidPaymentType } from "@/lib/validation";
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

    const buildPaidResponse = async (
      bookId: string,
      ownerClaimToken: string | null,
      paymentId: string | null
    ) => {
      const response = NextResponse.json({
        success: true,
        data: { status: "paid", bookId },
      });

      if (!ownerClaimToken) {
        return response;
      }

      const claimCookieValue = readCheckoutClaimCookie(request, sessionId);
      if (claimCookieValue !== ownerClaimToken) {
        return response;
      }

      const book = await prisma.book.findUnique({
        where: { id: bookId },
        select: { ownerTokenSalt: true },
      });

      if (!book?.ownerTokenSalt) {
        return response;
      }

      const ownerCookie = createBookOwnerCookie(bookId, book.ownerTokenSalt);
      response.cookies.set(ownerCookie.name, ownerCookie.value, ownerCookie.options);

      const clearedClaimCookie = clearCheckoutClaimCookie(sessionId);
      response.cookies.set(
        clearedClaimCookie.name,
        clearedClaimCookie.value,
        clearedClaimCookie.options
      );

      if (paymentId) {
        await prisma.payment.update({
          where: { id: paymentId },
          data: { ownerClaimToken: null },
        });
      }

      return response;
    };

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
        return buildPaidResponse(
          payment.bookId,
          payment.ownerClaimToken ?? null,
          payment.id
        );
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
        // Validate integrity before processing
        const matchResult = assertPaymentMatchesStripeSession(
          payment,
          session,
          session.metadata
        );

        if (!matchResult.ok) {
          console.error(`[VERIFY] Payment mismatch: reason=${matchResult.reason}`);
          // Return error status but do NOT update payment.status
          // so the Webhook retry path remains viable
          return NextResponse.json({
            success: true,
            data: { status: "error" },
          });
        }

        if (!isValidPaymentType(payment.type)) {
          return NextResponse.json({
            success: true,
            data: { status: "error" },
          });
        }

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
          type: payment.type,
          sourceBookId: payment.sourceBookId,
        });

        if (bookId) {
          return buildPaidResponse(bookId, payment.ownerClaimToken ?? null, payment.id);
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
