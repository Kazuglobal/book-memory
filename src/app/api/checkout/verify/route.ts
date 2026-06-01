import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  assertCanEditBook,
  clearCheckoutClaimCookie,
  createBookOwnerCookie,
  readCheckoutClaimCookie,
} from "@/lib/bookOwnership";
import { assertCanEditInterview } from "@/lib/interviewOwnership";
import { getStripe } from "@/lib/stripe";
import {
  shouldProcessWebhook,
  assertPaymentMatchesStripeSession,
} from "@/lib/checkout";
import { isValidPaymentType } from "@/lib/validation";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";
import { internalServerError } from "@/lib/apiSecurity";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type PaymentForClaim = {
  id: string;
  interviewId: string;
  ownerClaimToken: string | null;
  sourceBookId: string | null;
  type: string;
};

async function canClaimGeneratedBookFromExistingOwner(
  request: Request,
  payment: PaymentForClaim
): Promise<boolean> {
  if (payment.type === "regenerate" && payment.sourceBookId) {
    const sourceBook = await prisma.book.findUnique({
      where: { id: payment.sourceBookId },
      select: { ownerTokenSalt: true },
    });

    return assertCanEditBook(
      request,
      payment.sourceBookId,
      sourceBook?.ownerTokenSalt
    );
  }

  const interview = await prisma.interview.findUnique({
    where: { id: payment.interviewId },
    select: { ownerTokenSalt: true },
  });

  return assertCanEditInterview(
    request,
    payment.interviewId,
    interview?.ownerTokenSalt
  );
}

function isDevelopmentLoopbackRequest(request: Request): boolean {
  if (process.env.NODE_ENV !== "development") {
    return false;
  }

  try {
    const url = new URL(request.url);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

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
      paymentForClaim: PaymentForClaim | null
    ) => {
      const response = NextResponse.json({
        success: true,
        data: { status: "paid", bookId },
      });

      const ownerClaimToken = paymentForClaim?.ownerClaimToken ?? null;
      const hasLocalDevelopmentClaim = isDevelopmentLoopbackRequest(request);
      if (!ownerClaimToken && !hasLocalDevelopmentClaim) return response;

      const hasCheckoutClaim =
        ownerClaimToken !== null &&
        readCheckoutClaimCookie(request, sessionId) === ownerClaimToken;
      const hasExistingOwnerClaim = ownerClaimToken
        ? paymentForClaim !== null &&
          (await canClaimGeneratedBookFromExistingOwner(request, paymentForClaim))
        : false;

      if (!hasCheckoutClaim && !hasExistingOwnerClaim && !hasLocalDevelopmentClaim) {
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

      if (ownerClaimToken) {
        const clearedClaimCookie = clearCheckoutClaimCookie(sessionId);
        response.cookies.set(
          clearedClaimCookie.name,
          clearedClaimCookie.value,
          clearedClaimCookie.options
        );
      }

      if (paymentForClaim && ownerClaimToken) {
        await prisma.payment.update({
          where: { id: paymentForClaim.id },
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
          payment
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
          return buildPaidResponse(bookId, payment);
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
    return internalServerError(error, "api.checkout.verify.GET");
  }
}
