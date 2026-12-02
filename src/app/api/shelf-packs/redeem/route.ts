import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { DEFAULT_LOCALE, type SupportedLocale } from "@/lib/i18n";
import {
  assertCanEditInterview,
  readOwnedInterviewCookies,
  verifyInterviewOwnerToken,
} from "@/lib/interviewOwnership";
import { createBookOwnerCookie } from "@/lib/bookOwnership";
import {
  alertOnRapidShelfPackConsumption,
  claimShelfPackSeat,
  claimShelfPackSeatAndCreatePayment,
  getAvailableShelfPackSeat,
  type ClaimedShelfPackSeat,
} from "@/lib/shelfPack";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";
import { isValidId, isValidIllustrationStyle } from "@/lib/validation";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { checkCheckoutRateLimit, getClientKey } from "@/lib/rateLimit";
import { isD1Runtime } from "@/lib/d1Atomic";
import { hasGeminiQuotaForBook } from "@/lib/geminiQuota";
import { FREE_PLAN_KEY, PRICING_PLANS } from "@/lib/constants";
import { getStripe } from "@/lib/stripe";
import {
  peekCompletedCheckout,
  resolveBlockingPayment,
  type BlockingPaymentResolution,
} from "@/lib/pendingCheckout";
import { findActiveBookId } from "@/lib/funnelGate";

// The earlier order's state decides the answer (redeem never resumes a
// Stripe session, so "resume" cannot occur and counts as busy).
function respondToBlockingPayment(
  resolution: BlockingPaymentResolution,
  locale: SupportedLocale
): NextResponse | null {
  switch (resolution.kind) {
    case "proceed":
      return null;
    case "bookReady":
      return NextResponse.json({ success: true, data: { bookId: resolution.bookId } });
    case "verify":
      return NextResponse.json({
        success: true,
        data: { verifySessionId: resolution.sessionId },
      });
    case "seatUsed":
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelfPack.seatAlreadyUsed") },
        { status: 409 }
      );
    default:
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "checkout.alreadyInProgress") },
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

// S-M1: enforce "at most one prepaid shelf-pack seat per participant (browser)
// per shelf". Interview owner cookies are path="/", so the browser presents
// every interview it owns; we check whether any OTHER owned interview in the
// same shelf already consumed a seat (pending/paid shelf-pack Payment), verifying
// each owner cookie's signature to avoid false positives from forged cookies.
// Residual: clearing cookies / incognito yields a fresh identity — unavoidable
// without accounts (a deliberate product constraint); bounded by the pack's
// total seat count and per-IP rate limiting.
async function participantAlreadyHasSeat(
  request: Request,
  shelfId: string,
  currentInterviewId: string
): Promise<boolean> {
  const ownedCookies = readOwnedInterviewCookies(request).filter(
    (cookie) => cookie.interviewId !== currentInterviewId
  );
  if (ownedCookies.length === 0) {
    return false;
  }

  // Bound the work: a real participant owns a handful of interviews.
  const candidateIds = ownedCookies.slice(0, 30).map((cookie) => cookie.interviewId);
  const consumingInterviews = await prisma.interview.findMany({
    where: {
      id: { in: candidateIds },
      shelfId,
      payments: {
        some: { shelfPackId: { not: null }, status: { in: ["pending", "paid"] } },
      },
    },
    select: { id: true, ownerTokenSalt: true },
  });

  const valueByInterviewId = new Map(
    ownedCookies.map((cookie) => [cookie.interviewId, cookie.value])
  );
  return consumingInterviews.some(
    (interview) =>
      interview.ownerTokenSalt != null &&
      verifyInterviewOwnerToken(
        interview.id,
        interview.ownerTokenSalt,
        valueByInterviewId.get(interview.id) ?? ""
      )
  );
}

// 施策5: まとめ払いシートの消費。参加者は Stripe を通らず、
// シェルフの支払い済みパックから1シートを使って絵本を生成する。
// Payment 行（amountYen=0, shelfPackId 付き）を作ることで、既存の
// 生成・返金・監視パイプラインをそのまま流用する。
export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const rateLimit = await checkCheckoutRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.tooManyAttempts") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonObject(request);
    const interviewId = typeof body.interviewId === "string" ? body.interviewId : "";
    const illustrationStyle =
      typeof body.illustrationStyle === "string" ? body.illustrationStyle : "";

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "interview.invalidId") },
        { status: 400 }
      );
    }

    if (!isValidIllustrationStyle(illustrationStyle)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidIllustrationStyle") },
        { status: 400 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      select: { id: true, status: true, shelfId: true, ownerTokenSalt: true },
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
        { success: false, error: apiErrorText(locale, "interview.notCompleted") },
        { status: 400 }
      );
    }

    if (!interview.shelfId) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelfPack.notEligible") },
        { status: 400 }
      );
    }
    const shelfId = interview.shelfId;

    const existingPayment = await prisma.payment.findFirst({
      where: { interviewId, type: "initial", status: { in: ["pending", "paid"] } },
      orderBy: { createdAt: "desc" },
    });
    // UX-01: a Stripe checkout the participant abandoned must not keep the
    // prepaid seat out of reach. Expiring it is destructive, so it waits until
    // every check below says the seat can really be used.
    const abandonedStripeCheckout =
      existingPayment?.status === "pending" &&
      !existingPayment.shelfPackId &&
      existingPayment.plan !== FREE_PLAN_KEY
        ? existingPayment
        : null;

    if (existingPayment && !abandonedStripeCheckout) {
      // A paid order or a seat already in flight: answered without Stripe.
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
      // Stripe may already have taken this card payment (the webhook just has
      // not run yet): that buyer belongs on the success page, before any seat
      // check could tell them something untrue. Read-only.
      const completed = await peekCompletedCheckout(
        abandonedStripeCheckout,
        getStripe().checkout.sessions
      );
      const blocked = completed && respondToBlockingPayment(completed, locale);
      if (blocked) return blocked;
    }

    // The reader's live book (being made, done, or a refunded partial book)
    // is where they belong, instead of letting the same interview burn seats.
    const activeBookId = await findActiveBookId(interviewId);
    if (activeBookId) {
      return NextResponse.json({
        success: true,
        data: { bookId: activeBookId },
      });
    }

    // One prepaid seat per interview, whatever card checkout came after it:
    // a seat spent here (its book deleted) or still in flight is not handed
    // out again. Only the newest payment is examined above, so ask directly.
    const seatPayment = await prisma.payment.findFirst({
      where: { interviewId, shelfPackId: { not: null }, status: { in: ["pending", "paid"] } },
      select: { status: true },
    });
    if (seatPayment) {
      return seatPayment.status === "pending"
        ? NextResponse.json(
            { success: false, error: apiErrorText(locale, "checkout.alreadyInProgress") },
            { status: 400 }
          )
        : NextResponse.json(
            { success: false, error: apiErrorText(locale, "shelfPack.seatAlreadyUsed") },
            { status: 409 }
          );
    }

    if (await participantAlreadyHasSeat(request, shelfId, interviewId)) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "shelfPack.seatAlreadyUsed"),
        },
        { status: 409 }
      );
    }

    // Review 2026-09-02, F-2: don't consume a prepaid seat for a book today's
    // AI budget cannot finish. The seat's plan is only known after the claim,
    // so budget for the largest pack plan (premium).
    if (!(await hasGeminiQuotaForBook(PRICING_PLANS.premium.pages))) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.aiQuotaExceeded") },
        { status: 503, headers: { "Retry-After": "3600" } }
      );
    }

    if (abandonedStripeCheckout) {
      // Read-only first: with no seat left there is nothing to switch to, and
      // the participant's own checkout stays usable.
      if (!(await getAvailableShelfPackSeat(shelfId))) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "shelfPack.noSeatsLeft") },
          { status: 409 }
        );
      }
      // Expired, never resumed, so it can no longer be paid on top of the seat.
      // The partial unique index (one pending first purchase) means it must go
      // before the seat's ¥0 payment can be created.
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

    // S-L7: claim a seat and create the ¥0 Payment atomically. A crash between
    // the two would otherwise consume a seat with no Payment (and no return). A
    // P2002 from the partial-unique index (concurrent duplicate) rolls the whole
    // transaction back, returning the seat automatically — no explicit revert.
    let claimed: { seat: ClaimedShelfPackSeat; paymentId: string } | null;
    try {
      const stripeSessionId = `shelfpack_${randomUUID()}`;
      claimed = isD1Runtime()
        ? await claimShelfPackSeatAndCreatePayment({
            shelfId,
            interviewId,
            illustrationStyle,
            stripeSessionId,
          })
        : await prisma.$transaction(async (tx) => {
            const seat = await claimShelfPackSeat(shelfId, tx);
            if (!seat) {
              return null;
            }
            const payment = await tx.payment.create({
              data: {
                interviewId,
                email: seat.email,
                type: "initial",
                illustrationStyle,
                plan: seat.plan,
                pageCount: seat.pageCount,
                amountYen: 0,
                stripeSessionId,
                status: "pending",
                shelfPackId: seat.packId,
              },
            });
            return { seat, paymentId: payment.id };
          });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "checkout.alreadyInProgress") },
          { status: 409 }
        );
      }
      throw error;
    }

    if (!claimed) {
      // Another participant took the last seat after the check above. When the
      // reader's own checkout was already given up for it, say so: they have
      // to start the payment again.
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(
            locale,
            abandonedStripeCheckout ? "shelfPack.seatTakenCheckoutClosed" : "shelfPack.noSeatsLeft"
          ),
        },
        { status: 409 }
      );
    }

    const { seat, paymentId } = claimed;

    try {
      await alertOnRapidShelfPackConsumption(seat.packId);
    } catch (error) {
      console.error(
        `[ALERT][shelf_pack_monitoring_failed] packId=${seat.packId} action=check_log_pipeline`,
        error
      );
    }

    const bookId = await processPaymentAndGenerateBook({
      paymentId,
      stripePaymentIntentId: null,
      interviewId,
      illustrationStyle,
      plan: seat.plan,
      pageCount: seat.pageCount,
      type: "initial",
      // Unlike the Stripe paths there is no session metadata: redeem-time IS
      // purchase-time, so the request locale is the generation locale.
      ...(locale === DEFAULT_LOCALE ? {} : { locale }),
    });

    if (!bookId) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.generationStartFailed") },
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
      response.cookies.set(ownerCookie.name, ownerCookie.value, ownerCookie.options);
    }

    return response;
  } catch (error) {
    return internalServerError(error, "api.shelfPacks.redeem.POST", locale);
  }
}
