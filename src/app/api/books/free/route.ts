import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { DEFAULT_LOCALE, type SupportedLocale } from "@/lib/i18n";
import { assertCanEditInterview } from "@/lib/interviewOwnership";
import { createBookOwnerCookie } from "@/lib/bookOwnership";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";
import { isValidId, isValidIllustrationStyle } from "@/lib/validation";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { checkFreeBookRateLimit, checkFreeBookVerificationRateLimit, getClientKey } from "@/lib/rateLimit";
import {
  isFreeBookQuotaExceededError,
  reserveFreeBookDailyQuota,
} from "@/lib/geminiQuota";
import {
  FREE_BOOK_PAGES,
  FREE_BOOK_PLACEHOLDER_EMAIL,
  FREE_PLAN_KEY,
  INTERVIEW_MIN_TURNS,
} from "@/lib/constants";
import { getStripe } from "@/lib/stripe";
import {
  peekCompletedCheckout,
  resolveBlockingPayment,
  type BlockingPaymentResolution,
} from "@/lib/pendingCheckout";
import { findActiveBookId } from "@/lib/funnelGate";
import { findRedeemableShelfPackSeat } from "@/lib/shelfPackEligibility";
import {
  TURNSTILE_FREE_BOOK_ACTION,
  isTurnstileTokenCandidate,
  verifyTurnstileToken,
} from "@/lib/turnstile";

function respondToBlockingPayment(
  resolution: BlockingPaymentResolution,
  locale: SupportedLocale
): NextResponse | null {
  switch (resolution.kind) {
    case "proceed":
      return null;
    case "bookReady":
      return NextResponse.json({
        success: true,
        data: { bookId: resolution.bookId },
      });
    case "verify":
      return NextResponse.json({
        success: true,
        data: { verifySessionId: resolution.sessionId },
      });
    default:
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "checkout.alreadyInProgress"),
        },
        { status: 400 }
      );
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

// The rate-limit key is the client address percent-encoded and length-capped.
// Siteverify takes the address itself, and takes it as optional.
function toRemoteIp(clientKey: string): string | null {
  try {
    return decodeURIComponent(clientKey);
  } catch {
    return null; // The cap cut an escape in half: not an address anyway.
  }
}

/**
 * Creates a free 2-page mini-book (no dedicated cover image, shelf-publishable)
 * for a completed interview.
 *
 * Cost-protection guards:
 * 1. Interview must be completed with >= INTERVIEW_MIN_TURNS user answers.
 * 2. Cloudflare Turnstile human verification (fail-closed).
 * 3. At most 1 free mini-book per interview (even if deleted later).
 * 4. Strict per-IP rate limit (2 attempts per 24 hours).
 * 5. Isolated daily global cap (FREE_BOOK_DAILY_LIMIT, default 300/day) so free
 *    usage has a hard daily ceiling and never starves paid customers.
 */
export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const body = await readJsonObject(request, 16 * 1024);
    const interviewId =
      typeof body.interviewId === "string" ? body.interviewId : "";
    const illustrationStyle =
      typeof body.illustrationStyle === "string" ? body.illustrationStyle : "";
    const turnstileToken =
      typeof body.turnstileToken === "string"
        ? body.turnstileToken
        : typeof body["cf-turnstile-response"] === "string"
          ? body["cf-turnstile-response"]
          : "";

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.invalidId") },
        { status: 400 }
      );
    }

    if (!isValidIllustrationStyle(illustrationStyle)) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "common.invalidIllustrationStyle"),
        },
        { status: 400 }
      );
    }

    if (!isTurnstileTokenCandidate(turnstileToken)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "freeBook.botCheckFailed") },
        { status: 403 }
      );
    }

    const clientKey = getClientKey(request);
    const verificationLimit = await checkFreeBookVerificationRateLimit(clientKey);
    if (!verificationLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.tooManyRequests") },
        { status: 429, headers: { "Retry-After": String(verificationLimit.retryAfterSeconds) } }
      );
    }

    const turnstile = await verifyTurnstileToken({
      token: turnstileToken,
      expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      remoteIp: toRemoteIp(clientKey),
    });
    if (!turnstile.ok) {
      if (turnstile.reason === "misconfigured") {
        return NextResponse.json(
          {
            success: false,
            error: apiErrorText(locale, "freeBook.unavailable"),
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "freeBook.botCheckFailed"),
        },
        { status: 403 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      select: {
        id: true,
        status: true,
        shelfId: true,
        ownerTokenSalt: true,
        turns: { select: { role: true } },
      },
    });

    if (!interview) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.notFound") },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditInterview(
      request,
      interviewId,
      interview.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.notFound") },
        { status: 404 }
      );
    }

    if (interview.status !== "completed") {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "interview.notCompleted"),
        },
        { status: 400 }
      );
    }

    const userAnswerCount = interview.turns.filter(
      (turn) => turn.role === "user"
    ).length;
    if (userAnswerCount < INTERVIEW_MIN_TURNS) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "interview.minTurnsRequired", {
            min: INTERVIEW_MIN_TURNS,
            current: userAnswerCount,
          }),
        },
        { status: 400 }
      );
    }

    const existingPayment = await prisma.payment.findFirst({
      where: {
        interviewId,
        type: "initial",
        status: { in: ["pending", "paid"] },
      },
      orderBy: { createdAt: "desc" },
    });

    const abandonedStripeCheckout =
      existingPayment?.status === "pending" &&
      !existingPayment.shelfPackId &&
      existingPayment.plan !== FREE_PLAN_KEY
        ? existingPayment
        : null;

    if (existingPayment && !abandonedStripeCheckout) {
      const blocked = respondToBlockingPayment(
        await resolveBlockingPayment({
          payment: existingPayment,
          requested: null,
          sessions: getStripe().checkout.sessions,
        }),
        locale
      );
      if (blocked) return blocked;
    }

    if (abandonedStripeCheckout) {
      const completed = await peekCompletedCheckout(
        abandonedStripeCheckout,
        getStripe().checkout.sessions
      );
      const blocked = completed && respondToBlockingPayment(completed, locale);
      if (blocked) return blocked;
    }

    const activeBookId = await findActiveBookId(interviewId);
    if (activeBookId) {
      return NextResponse.json({
        success: true,
        data: { bookId: activeBookId },
      });
    }

    // One free 2-page mini-book per interview, even if the user later deletes it.
    const priorFreePayment = await prisma.payment.findFirst({
      where: {
        interviewId,
        plan: FREE_PLAN_KEY,
        status: { in: ["pending", "paid"] },
      },
      select: { status: true },
    });
    if (priorFreePayment) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(
            locale,
            priorFreePayment.status === "pending"
              ? "checkout.alreadyInProgress"
              : "freeBook.alreadyUsed"
          ),
        },
        { status: 409 }
      );
    }

    // A free book becomes this interview's live book, after which the prepaid
    // seat can no longer be reached: while the organizer has one this
    // participant may use, they get the full book it already paid for instead.
    if (
      interview.shelfId &&
      (await findRedeemableShelfPackSeat({
        shelfId: interview.shelfId,
        interviewId,
        cookieHeader: request.headers.get("cookie"),
      }))
    ) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "freeBook.shelfPackAvailable"),
        },
        { status: 409 }
      );
    }

    const rateLimit = await checkFreeBookRateLimit(clientKey);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "freeBook.tooManyGenerations"),
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    if (abandonedStripeCheckout) {
      const blocked = respondToBlockingPayment(
        await resolveBlockingPayment({
          payment: abandonedStripeCheckout,
          requested: null,
          sessions: getStripe().checkout.sessions,
        }),
        locale
      );
      if (blocked) return blocked;
    }

    let releaseQuota: () => Promise<void>;
    try {
      releaseQuota = await reserveFreeBookDailyQuota();
    } catch (error) {
      if (isFreeBookQuotaExceededError(error)) {
        return NextResponse.json(
          {
            success: false,
            error: apiErrorText(locale, "freeBook.dailyLimitReached"),
          },
          { status: 503, headers: { "Retry-After": "3600" } }
        );
      }
      console.error("[api.books.free.POST] free quota verification failed:", error);
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "freeBook.unavailable"),
        },
        { status: 503 }
      );
    }

    let paymentId: string;
    try {
      const payment = await prisma.payment.create({
        data: {
          interviewId,
          email: FREE_BOOK_PLACEHOLDER_EMAIL,
          type: "initial",
          illustrationStyle,
          plan: FREE_PLAN_KEY,
          pageCount: FREE_BOOK_PAGES,
          amountYen: 0,
          stripeSessionId: `free_${randomUUID()}`,
          status: "pending",
        },
        select: { id: true },
      });
      paymentId = payment.id;
    } catch (error) {
      await releaseQuota();
      if (isUniqueConstraintError(error)) {
        return NextResponse.json(
          {
            success: false,
            error: apiErrorText(locale, "checkout.alreadyInProgress"),
          },
          { status: 409 }
        );
      }
      throw error;
    }

    const bookId = await processPaymentAndGenerateBook({
      paymentId,
      stripePaymentIntentId: null,
      interviewId,
      illustrationStyle,
      plan: FREE_PLAN_KEY,
      pageCount: FREE_BOOK_PAGES,
      type: "initial",
      ...(locale === DEFAULT_LOCALE ? {} : { locale }),
    });

    if (!bookId) {
      await releaseQuota();
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "book.generationStartFailed"),
        },
        { status: 500 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { ownerTokenSalt: true },
    });

    const response = NextResponse.json({
      success: true,
      data: { bookId },
    });

    if (book?.ownerTokenSalt) {
      const ownerCookie = createBookOwnerCookie(bookId, book.ownerTokenSalt);
      response.cookies.set(
        ownerCookie.name,
        ownerCookie.value,
        ownerCookie.options
      );
    }

    return response;
  } catch (error) {
    return internalServerError(error, "api.books.free.POST", locale);
  }
}
