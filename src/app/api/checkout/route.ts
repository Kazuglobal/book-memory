import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBaseUrl, getStripeTaxMode } from "@/lib/appConfig";
import {
  assertCanEditBook,
  createCheckoutClaimCookie,
  createCheckoutClaimToken,
  hashCheckoutClaimToken,
} from "@/lib/bookOwnership";
import { assertCanEditInterview } from "@/lib/interviewOwnership";
import { findActiveBookId } from "@/lib/funnelGate";
import { getStripe, getStripePrices } from "@/lib/stripe";
import { isCustomPlan } from "@/lib/constants";
import {
  checkoutTotalMatches,
  checkoutUsesInclusivePrice,
  expireOrphanedCheckout,
  validateCheckoutRequest,
  getPageCountForPlan,
  getPriceYenForPlan,
} from "@/lib/checkout";
import {
  assertSameOriginRequest,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { checkCheckoutRateLimit, getClientKey } from "@/lib/rateLimit";
import { hasGeminiQuotaForBook } from "@/lib/geminiQuota";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import {
  resolveBlockingPayment,
  type BlockingPaymentResolution,
} from "@/lib/pendingCheckout";
import {
  DEFAULT_LOCALE,
  pickText,
  type LocalizedText,
  type SupportedLocale,
} from "@/lib/i18n";
import type { PricingPlan } from "@/lib/constants";
import type { CheckoutRequest } from "@/types";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

// カスタムプランの Stripe Checkout 表示テキスト（サーバー専用のため errors 辞書には
// 入れない）。ja は従来の文言とバイト単位で同一に保つこと。
function getCustomPlanProductData(
  pageCount: number,
  locale: SupportedLocale
): { name: string; description: string } {
  const name: LocalizedText = {
    ja: `おもいだな カスタム (${pageCount}ページ)`,
    en: `Omoidana Custom (${pageCount} pages)`,
  };
  const description: LocalizedText = {
    ja: "ご指定ページ数で生成",
    en: "Generated with your chosen page count",
  };
  return {
    name: pickText(name, locale),
    description: pickText(description, locale),
  };
}

// UX-01: answers a request that is blocked by an earlier pending/paid Payment
// for the same interview or source book (see lib/pendingCheckout.ts). Returns
// null when the blocker is gone and a new Stripe session may be created.
async function respondToBlockingPayment(
  resolution: BlockingPaymentResolution,
  busyError: string
): Promise<NextResponse | null> {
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
    case "resume": {
      // Re-issued only after the ownership check above. Rotate to a fresh raw
      // claim token in the HttpOnly cookie while storing only its SHA-256
      // verifier in D1 so the database never holds a replayable bearer secret.
      const freshClaimToken = createCheckoutClaimToken();
      const rotated = await prisma.payment.updateMany({
        where: { id: resolution.paymentId, status: "pending" },
        data: { ownerClaimToken: hashCheckoutClaimToken(freshClaimToken) },
      });
      if (rotated.count === 0) {
        return NextResponse.json({
          success: true,
          data: { verifySessionId: resolution.sessionId },
        });
      }
      const response = NextResponse.json({
        success: true,
        data: { checkoutUrl: resolution.checkoutUrl },
      });
      const claimCookie = createCheckoutClaimCookie(
        resolution.sessionId,
        freshClaimToken
      );
      response.cookies.set(claimCookie.name, claimCookie.value, claimCookie.options);
      return response;
    }
    // A card purchase is never refused for a spent seat; kept for exhaustiveness.
    case "seatUsed":
    case "busy":
      return NextResponse.json({ success: false, error: busyError }, { status: 400 });
  }
}

/**
 * A paid regeneration whose book ended partial (refund held for review, so the
 * payment stays "paid") or failed never replaced the source book: it must not
 * block making that book again.
 */
async function regenerationEndedWithoutReplacing(payment: {
  status: string;
  bookId: string | null;
}): Promise<boolean> {
  if (payment.status !== "paid" || !payment.bookId) return false;
  const book = await prisma.book.findUnique({
    where: { id: payment.bookId },
    select: { isLatest: true, status: true },
  });
  return Boolean(book && !book.isLatest && (book.status === "partial" || book.status === "failed"));
}

function getCheckoutErrorMessage(error: unknown, locale: SupportedLocale): string {
  const message = error instanceof Error ? error.message : "Unknown error";

  if (
    /No such price:/i.test(message) &&
    /similar object exists in (test|live) mode/i.test(message)
  ) {
    // 環境変数名などの原因は利用者には見せず、運用側だけがログで分かるようにする。
    console.error(
      "[api.checkout.POST] Stripe key mode and STRIPE_PRICE_* mode differ (live vs test):",
      message
    );
    return apiErrorText(locale, "checkout.stripeModeMismatch");
  }

  console.error("[api.checkout.POST]", error);
  return apiErrorText(locale, "checkout.startFailed");
}

export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const rateLimit = await checkCheckoutRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "checkout.tooManyAttempts") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const body = (await readJsonObject(request)) as unknown as CheckoutRequest;

    const validation = validateCheckoutRequest(body, locale);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }

    const checkoutType = body.type ?? "initial";
    const { illustrationStyle, plan } = body;
    const email = body.email.trim().toLowerCase();

    const pageCount = getPageCountForPlan(plan, body.customPageCount);
    if (pageCount === null) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "checkout.pageCountResolutionFailed"),
        },
        { status: 400 }
      );
    }

    const amountYen = getPriceYenForPlan(plan, pageCount);
    if (amountYen === null) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "checkout.priceCalculationFailed"),
        },
        { status: 400 }
      );
    }

    // Review 2026-09-02, F-2: never take money for a book today's AI budget
    // cannot finish (that would only end in an automatic refund).
    if (!(await hasGeminiQuotaForBook(pageCount))) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.aiQuotaExceeded") },
        { status: 503, headers: { "Retry-After": "3600" } }
      );
    }

    const stripe = getStripe();
    const baseUrl = getBaseUrl(request.url);
    let interviewId: string;
    let successUrl = `${baseUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`;
    let cancelUrl: string;
    let sessionMetadata: Record<string, string>;
    let paymentData: {
      interviewId: string;
      email: string;
      type: string;
      illustrationStyle: string;
      plan: string;
      pageCount: number;
      amountYen: number;
      stripeSessionId?: string;
      status: "pending";
      sourceBookId?: string;
    };

    if (checkoutType === "regenerate") {
      const sourceBookId = body.bookId!;
      const sourceBook = await prisma.book.findUnique({
        where: { id: sourceBookId },
        select: { id: true, interviewId: true, status: true, isLatest: true, ownerTokenSalt: true },
      });

      if (!sourceBook) {
        return NextResponse.json(
          {
            success: false,
            error: apiErrorText(locale, "checkout.regenerateSourceNotFound"),
          },
          { status: 404 }
        );
      }

      const canEditSourceBook = await assertCanEditBook(
        request,
        sourceBookId,
        sourceBook.ownerTokenSalt
      );

      if (!canEditSourceBook) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "book.notFound") },
          { status: 404 }
        );
      }

      // An old tab of a version that has since been replaced: the latest book
      // answers it (the regenerate card links to it instead of moving there).
      if (!sourceBook.isLatest) {
        const latestBookId = await findActiveBookId(sourceBook.interviewId);
        if (latestBookId) {
          return NextResponse.json({ success: true, data: { bookId: latestBookId } });
        }
      }

      // The screens offer regeneration only on the latest finished book; any
      // other source fails the regeneration guard after payment and is refunded.
      if (!sourceBook.isLatest || !["completed", "partial"].includes(sourceBook.status)) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "checkout.regenerateNotAvailable") },
          { status: 400 }
        );
      }

      interviewId = sourceBook.interviewId;
      cancelUrl = `${baseUrl}/book/${sourceBookId}`;
      successUrl = `${successUrl}&regen=true`;

      const existingPayment = await prisma.payment.findFirst({
        where: {
          sourceBookId,
          type: "regenerate",
          status: { in: ["pending", "paid"] },
        },
      });

      if (existingPayment && !(await regenerationEndedWithoutReplacing(existingPayment))) {
        const blocked = await respondToBlockingPayment(
          await resolveBlockingPayment({
            payment: existingPayment,
            requested: {
              email,
              type: "regenerate",
              illustrationStyle,
              plan,
              pageCount,
              amountYen,
              sourceBookId,
              locale,
            },
            sessions: stripe.checkout.sessions,
          }),
          apiErrorText(locale, "checkout.regenerateAlreadyInProgress")
        );
        if (blocked) return blocked;
      }

      sessionMetadata = {
        interviewId,
        illustrationStyle,
        plan,
        pageCount: String(pageCount),
        type: "regenerate",
        bookId: sourceBookId,
      };
      paymentData = {
        interviewId,
        email,
        type: "regenerate",
        illustrationStyle,
        plan,
        pageCount,
        amountYen,
        status: "pending",
        sourceBookId,
      };
    } else {
      interviewId = body.interviewId!;
      cancelUrl = `${baseUrl}/plan-select/${interviewId}?style=${illustrationStyle}`;

      const interview = await prisma.interview.findUnique({
        where: { id: interviewId },
      });

      if (!interview || interview.status !== "completed") {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "interview.notCompleted") },
          { status: 400 }
        );
      }

      const canEditInterview = await assertCanEditInterview(
        request,
        interviewId,
        interview.ownerTokenSalt
      );

      if (!canEditInterview) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "interview.notFound") },
          { status: 404 }
        );
      }

      // A live book (being made, done, or partial) already answers this
      // interview. A second first purchase could only fail and be refunded,
      // e.g. from a stale tab after a partial book's refund freed the payment.
      const activeBookId = await findActiveBookId(interviewId);
      if (activeBookId) {
        return NextResponse.json({ success: true, data: { bookId: activeBookId } });
      }

      // Only this interview's own first purchase can block another one: a
      // regeneration's checkout must never be expired from here. Newest first,
      // so a spent order (its book deleted) cannot hide a live pending one.
      const existingPayment = await prisma.payment.findFirst({
        where: {
          interviewId,
          type: "initial",
          status: { in: ["pending", "paid"] },
        },
        orderBy: { createdAt: "desc" },
      });

      if (existingPayment) {
        const blocked = await respondToBlockingPayment(
          await resolveBlockingPayment({
            payment: existingPayment,
            requested: {
              email,
              type: "initial",
              illustrationStyle,
              plan,
              pageCount,
              amountYen,
              sourceBookId: null,
              locale,
            },
            sessions: stripe.checkout.sessions,
          }),
          apiErrorText(locale, "checkout.alreadyInProgress")
        );
        if (blocked) return blocked;
      }

      sessionMetadata = {
        interviewId,
        illustrationStyle,
        plan,
        pageCount: String(pageCount),
        type: "initial",
      };
      paymentData = {
        interviewId,
        email,
        type: "initial",
        illustrationStyle,
        plan,
        pageCount,
        amountYen,
        status: "pending",
      };
    }

    // 決済経路の locale 伝播: webhook/verify は Stripe 署名付き metadata から
    // 生成言語を復元する（Payment テーブルに locale カラムは持たせない方針）。
    // 既定 locale（ja）のセッションは従来とバイト単位で同一に保つため、
    // 非デフォルト locale のときだけキーを付与する（欠落 = DEFAULT_LOCALE）。
    if (locale !== DEFAULT_LOCALE) {
      sessionMetadata = { ...sessionMetadata, locale };
    }

    // 総額表示（税込）の前提を automatic_tax でも保つため inclusive を明示する。
    // これにより amount_total == amountYen が維持され、Webhook/verify の整合チェックが
    // 正常購入を誤って弾かない。定額プランは Stripe Price ID 側の tax_behavior 設定
    // （ダッシュボードで inclusive に設定）に従う必要がある（runbook 参照）。
    const taxModeAutomatic = getStripeTaxMode() === "automatic";
    const requireInclusivePrice = taxModeAutomatic && !isCustomPlan(plan);
    const lineItem = isCustomPlan(plan)
      ? {
          price_data: {
            currency: "jpy",
            unit_amount: amountYen,
            ...(taxModeAutomatic ? { tax_behavior: "inclusive" as const } : {}),
            product_data: getCustomPlanProductData(pageCount, locale),
          },
          quantity: 1 as const,
        }
      : { price: getStripePrices()[plan as PricingPlan], quantity: 1 as const };

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      currency: "jpy",
      adaptive_pricing: { enabled: false },
      customer_email: email,
      line_items: [lineItem],
      metadata: sessionMetadata,
      success_url: successUrl,
      cancel_url: cancelUrl,
      ...(taxModeAutomatic ? { automatic_tax: { enabled: true } } : {}),
      ...(requireInclusivePrice ? { expand: ["line_items"] } : {}),
    });

    // Compare Stripe's actual price before giving the buyer a payable URL.
    // With automatic tax, inclusive pricing also keeps the total fixed once
    // Stripe learns the buyer's tax location.
    if (
      !session.url ||
      !checkoutTotalMatches(session, amountYen) ||
      (requireInclusivePrice && !checkoutUsesInclusivePrice(session))
    ) {
      console.error("[ALERT][checkout_price_mismatch]", { sessionId: session.id, plan });
      await expireOrphanedCheckout(stripe.checkout.sessions, session.id);
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "checkout.startFailed") },
        { status: 503 }
      );
    }

    const ownerClaimToken = createCheckoutClaimToken();

    try {
      await prisma.payment.create({
        data: {
          ...paymentData,
          stripeSessionId: session.id,
          ownerClaimToken: hashCheckoutClaimToken(ownerClaimToken),
        },
      });
    } catch (error) {
      // A concurrent request won the race and already created the in-flight
      // (pending) payment for this interview / source book. The partial unique
      // index on Payment is the DB-level backstop for the app-level findFirst
      // guard above (which has a TOCTOU window). Surface a conflict rather than
      // a 500 so the user is not double-charged via a second Stripe session.
      if (isUniqueConstraintError(error)) {
        // The Stripe session created just above is now orphaned (no Payment row
        // references it). Expire it best-effort so it can never be paid and left
        // stranded; never let cleanup failure mask the conflict response.
        await expireOrphanedCheckout(stripe.checkout.sessions, session.id);
        return NextResponse.json(
          {
            success: false,
            error:
              checkoutType === "regenerate"
                ? apiErrorText(locale, "checkout.regenerateAlreadyInProgress")
                : apiErrorText(locale, "checkout.alreadyInProgress"),
          },
          { status: 409 }
        );
      }
      throw error;
    }

    const response = NextResponse.json({
      success: true,
      data: { checkoutUrl: session.url },
    });

    const claimCookie = createCheckoutClaimCookie(session.id, ownerClaimToken);
    response.cookies.set(claimCookie.name, claimCookie.value, claimCookie.options);

    return response;
  } catch (error) {
    return NextResponse.json(
      { success: false, error: getCheckoutErrorMessage(error, locale) },
      { status: 500 }
    );
  }
}
