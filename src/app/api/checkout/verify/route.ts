import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  assertCanEditBook,
  clearCheckoutClaimCookie,
  createBookOwnerCookie,
  isCheckoutClaimWindowOpen,
  matchesCheckoutClaimToken,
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
import { recoverStalledGeneration } from "@/lib/generationRecovery";
import {
  assertSameOriginRequest,
  internalServerError,
  sameOriginError,
} from "@/lib/apiSecurity";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { checkCheckoutVerifyRateLimit, getClientKey } from "@/lib/rateLimit";
import { resolveStalePendingIntegrityMismatch } from "@/lib/paymentIntegrity";
import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";
// 600s requires the Vercel Pro plan (Hobby caps at 300s). Must stay below the
// stale-generation watchdog (12 min) so timed-out runs still auto-refund.
export const maxDuration = 600;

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

// 決済経路の locale 伝播: 生成言語は「購入時」の locale（Stripe 署名付き
// metadata.locale）から復元する。現在のリクエスト locale ではない点に注意。
// 欠落・不正値は DEFAULT_LOCALE（ja）。金額・整合性検証には関与しない。
function localeFromSessionMetadata(
  metadata: Record<string, string> | null | undefined
): SupportedLocale {
  const value = metadata?.locale;
  return value != null && isSupportedLocale(value) ? value : DEFAULT_LOCALE;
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
  const locale = getLocaleFromRequest(request);
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("session_id");

    if (!sessionId) {
      return NextResponse.json(
        { success: false, error: "session_id is required" },
        { status: 400 }
      );
    }

    const rateLimit = await checkCheckoutVerifyRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.tooManyRequests") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const buildPaidResponse = async (
      bookId: string,
      paymentForClaim: PaymentForClaim | null,
      onAuthorized?: () => Promise<void>
    ) => {
      // Only disclose the generated bookId to a caller that can prove ownership:
      // already holds this book's owner cookie, a matching checkout claim cookie,
      // an existing owner cookie for the source resource, or a local dev loopback.
      // A bare session_id holder — session_id can leak via Referer/logs — gets
      // status:"paid" without the identifier, so it cannot probe/link books it
      // does not own.
      const unauthorizedResponse = () =>
        NextResponse.json({ success: true, data: { status: "paid" } });
      const authorizedResponse = () =>
        NextResponse.json({ success: true, data: { status: "paid", bookId } });

      const book = await prisma.book.findUnique({
        where: { id: bookId },
        select: { ownerTokenSalt: true, createdAt: true },
      });

      if (!book?.ownerTokenSalt) {
        return unauthorizedResponse();
      }

      // Re-visiting the success page after the first verify already issued the
      // owner cookie: the requester already owns the book, so re-disclose bookId
      // to let the page navigate to /generate. Now that the browser has proven
      // it persisted ehon_owner_<bookId>, opportunistically erase the plaintext
      // claim token from D1 (SUX-07).
      if (await assertCanEditBook(request, bookId, book.ownerTokenSalt)) {
        if (paymentForClaim?.ownerClaimToken) {
          await prisma.payment
            .updateMany({
              where: { id: paymentForClaim.id, ownerClaimToken: { not: null } },
              data: { ownerClaimToken: null },
            })
            .catch((error: unknown) => {
              console.warn(
                `[VERIFY] opportunistic ownerClaimToken clear failed paymentId=${paymentForClaim.id}`,
                error
              );
            });
        }
        await onAuthorized?.();
        return authorizedResponse();
      }

      // SUX-07: Do not clear Payment.ownerClaimToken before the client confirms
      // receipt of ehon_owner_<bookId> — a dropped HTTP response would lock the
      // buyer out of self-recovery. Instead, bound claiming to book.createdAt + 6h
      // (anchoring to book creation rather than payment creation preserves UX-01
      // 24-hour resumed Stripe sessions), clear the client's claim cookie via
      // Set-Cookie, and scrub expired tokens in the daily retention cron.
      const ownerClaimToken = paymentForClaim?.ownerClaimToken ?? null;
      const claimWindowOpen =
        book.createdAt instanceof Date && isCheckoutClaimWindowOpen(book.createdAt);
      const hasLocalDevelopmentClaim = isDevelopmentLoopbackRequest(request);
      if ((!ownerClaimToken || !claimWindowOpen) && !hasLocalDevelopmentClaim) {
        return unauthorizedResponse();
      }

      const hasCheckoutClaim =
        claimWindowOpen &&
        ownerClaimToken !== null &&
        matchesCheckoutClaimToken(
          ownerClaimToken,
          readCheckoutClaimCookie(request, sessionId)
        );
      const hasExistingOwnerClaim =
        claimWindowOpen &&
        ownerClaimToken !== null &&
        paymentForClaim !== null &&
        (await canClaimGeneratedBookFromExistingOwner(request, paymentForClaim));

      if (!hasCheckoutClaim && !hasExistingOwnerClaim && !hasLocalDevelopmentClaim) {
        return unauthorizedResponse();
      }

      await onAuthorized?.();
      const response = authorizedResponse();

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
        const paidBookId = payment.bookId;
        // Recover a book whose queue chain was lost (dead-lettered delivery,
        // deployment mid-flight). Only an owner may trigger this — a bare
        // session_id holder must not be able to stack duplicate chains — and
        // only once the queue has been idle long enough that the book is not
        // merely waiting behind other books (generationLiveness.ts).
        const requeueIfStalled = async () => {
          try {
            await recoverStalledGeneration(paidBookId);
          } catch (error) {
            // Recovery is best effort; the owner still needs the bookId.
            console.error("[ALERT][generation_requeue_failed] verify", error);
          }
        };
        return buildPaidResponse(paidBookId, payment, requeueIfStalled);
      }

      return NextResponse.json({
        success: true,
        data: { status: "processing", paymentId: payment.id },
      });
    }

    // A partial book (some illustrations missing) is refunded automatically but
    // still delivered, so a refunded payment can carry a readable book: send the
    // owner to it instead of the "refunded, start over" screen.
    if (
      (payment.status === "refunded" || payment.status === "paid_generation_failed") &&
      payment.bookId
    ) {
      const refundedBook = await prisma.book.findUnique({
        where: { id: payment.bookId },
        select: { status: true },
      });
      if (refundedBook?.status === "partial") {
        return buildPaidResponse(payment.bookId, payment);
      }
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
          // Leave the payment pending while the webhook retry window is open, but
          // once the grace period elapses force-resolve it to a terminal status so
          // captured funds are never stranded in "pending" forever (the webhook
          // may never arrive if the webhook secret is misconfigured).
          const transitioned = await resolveStalePendingIntegrityMismatch({
            paymentId: payment.id,
            createdAt: payment.createdAt,
            reason: matchResult.reason,
          });
          console.error(
            `[VERIFY] Payment mismatch: reason=${matchResult.reason}${
              transitioned ? " — grace elapsed, marked paid_integrity_mismatch" : ""
            }`
          );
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

        const generationLocale = localeFromSessionMetadata(session.metadata);

        const bookId = await processPaymentAndGenerateBook({
          paymentId: payment.id,
          stripePaymentIntentId,
          interviewId: payment.interviewId,
          illustrationStyle: payment.illustrationStyle,
          plan: payment.plan,
          pageCount: payment.pageCount,
          type: payment.type,
          sourceBookId: payment.sourceBookId,
          // 非デフォルト locale のときだけ渡す: ja の呼び出しは従来と同一に保つ
          // （processPaymentAndGenerateBook 側の既定値が DEFAULT_LOCALE）。
          ...(generationLocale === DEFAULT_LOCALE
            ? {}
            : { locale: generationLocale }),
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
    return internalServerError(error, "api.checkout.verify.GET", locale);
  }
}

/**
 * Confirms the browser received and persisted ehon_owner_<bookId> during the
 * normal /checkout/success flow, immediately invalidating Payment.ownerClaimToken
 * instead of leaving it active for the 6-hour fallback recovery window.
 */
export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    if (!assertSameOriginRequest(request).ok) {
      return sameOriginError(locale);
    }

    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("session_id");
    if (!sessionId) {
      return NextResponse.json(
        { success: false, error: "session_id is required" },
        { status: 400 }
      );
    }

    const rateLimit = await checkCheckoutVerifyRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.tooManyRequests") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const payment = await prisma.payment.findUnique({
      where: { stripeSessionId: sessionId },
      select: { id: true, bookId: true, ownerClaimToken: true },
    });

    if (!payment?.bookId) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: payment.bookId },
      select: { ownerTokenSalt: true },
    });

    if (!book?.ownerTokenSalt || !(await assertCanEditBook(request, payment.bookId, book.ownerTokenSalt))) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    if (payment.ownerClaimToken) {
      await prisma.payment.updateMany({
        where: { id: payment.id, ownerClaimToken: { not: null } },
        data: { ownerClaimToken: null },
      });
    }

    const response = NextResponse.json({
      success: true,
      data: { acknowledged: true },
    });
    const clearedClaimCookie = clearCheckoutClaimCookie(sessionId);
    response.cookies.set(
      clearedClaimCookie.name,
      clearedClaimCookie.value,
      clearedClaimCookie.options
    );
    return response;
  } catch (error) {
    return internalServerError(error, "api.checkout.verify.POST", locale);
  }
}
