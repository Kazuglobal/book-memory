import { PRICING_PLANS, CUSTOM_PLAN_CONFIG, calculateCustomPriceYen, isCustomPlan } from "./constants";
import type { PricingPlan } from "./constants";
import {
  isValidId,
  isValidIllustrationStyle,
  isValidPricingPlan,
  isValidCheckoutPlan,
  isValidCustomPageCount,
  isValidPaymentType,
} from "./validation";
import { MAX_EMAIL_LENGTH } from "./apiSecurity";
import type { CheckoutRequest } from "@/types";
import type Stripe from "stripe";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCheckoutRequest(
  params: CheckoutRequest
): { valid: boolean; error?: string } {
  if (!params || typeof params !== "object") {
    return { valid: false, error: "入力内容が正しくありません" };
  }

  const checkoutType = params.type ?? "initial";

  if (!isValidPaymentType(checkoutType)) {
    return { valid: false, error: "無効な決済種別です" };
  }

  if (checkoutType === "regenerate") {
    if (!params.bookId || !isValidId(params.bookId)) {
      return { valid: false, error: "無効な再生成元の絵本IDです" };
    }
  } else if (!params.interviewId || !isValidId(params.interviewId)) {
    return { valid: false, error: "無効なインタビューIDです" };
  }

  if (!params.illustrationStyle || !isValidIllustrationStyle(params.illustrationStyle)) {
    return { valid: false, error: "無効なイラストスタイルです" };
  }

  if (!params.plan || !isValidCheckoutPlan(params.plan)) {
    return { valid: false, error: "無効なプランです" };
  }

  if (isCustomPlan(params.plan)) {
    if (!isValidCustomPageCount(params.customPageCount)) {
      return {
        valid: false,
        error: `カスタムプランのページ数は${CUSTOM_PLAN_CONFIG.minPages}〜${CUSTOM_PLAN_CONFIG.maxPages}ページの整数で指定してください`,
      };
    }
  }

  if (
    typeof params.email !== "string" ||
    params.email.length > MAX_EMAIL_LENGTH ||
    !EMAIL_PATTERN.test(params.email)
  ) {
    return { valid: false, error: "有効なメールアドレスを入力してください" };
  }

  return { valid: true };
}

export function getPageCountForPlan(plan: string, customPageCount?: number): number | null {
  if (isCustomPlan(plan)) {
    return isValidCustomPageCount(customPageCount) ? customPageCount : null;
  }
  if (!isValidPricingPlan(plan)) return null;
  return PRICING_PLANS[plan as PricingPlan].pages;
}

export function getPriceYenForPlan(plan: string, pageCount?: number): number | null {
  if (isCustomPlan(plan)) {
    if (!isValidCustomPageCount(pageCount)) return null;
    return calculateCustomPriceYen(pageCount);
  }
  if (!isValidPricingPlan(plan)) return null;
  return PRICING_PLANS[plan as PricingPlan].priceYen;
}

export function shouldProcessWebhook(paymentStatus: string): boolean {
  return paymentStatus === "pending";
}

export function recommendPlan(answerCount: number): PricingPlan {
  if (answerCount <= 4) return "light";
  if (answerCount <= 7) return "standard";
  return "premium";
}

export function getCheckoutRedirectTarget(data?: {
  bookId?: string;
  checkoutUrl?: string;
}): string | null {
  if (data?.bookId) {
    return `/book/${data.bookId}`;
  }

  return data?.checkoutUrl ?? null;
}

export type CheckoutSuccessPageStatus =
  | "processing"
  | "refunded"
  | "generation_failed"
  | "integrity_error"
  | "error";

export function getCheckoutSuccessPageStatus(
  paymentStatus: string
): CheckoutSuccessPageStatus {
  if (paymentStatus === "processing" || paymentStatus === "pending") {
    return "processing";
  }

  if (paymentStatus === "refunded") {
    return "refunded";
  }

  if (paymentStatus === "paid_generation_failed") {
    return "generation_failed";
  }

  if (paymentStatus === "paid_integrity_mismatch") {
    return "integrity_error";
  }

  return "error";
}

export function getCheckoutSuccessProcessingMessage(
  isRegenerate: boolean
): string {
  if (isRegenerate) {
    return "決済が完了しました！\n絵本を再生成しています...";
  }

  return "決済が完了しました！\n絵本を準備しています...";
}

export type PaymentMismatchReason =
  | "plan"
  | "pageCount"
  | "amount"
  | "style"
  | "type"
  | "sourceBook";

type PaymentRow = {
  plan: string;
  pageCount: number;
  amountYen: number;
  illustrationStyle: string;
  type: string | null;
  sourceBookId: string | null;
};

export function assertPaymentMatchesStripeSession(
  payment: PaymentRow,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string> | null
): { ok: true } | { ok: false; reason: PaymentMismatchReason } {
  const metaPageCount =
    metadata?.pageCount != null ? parseInt(metadata.pageCount, 10) : null;

  if (metadata?.plan !== payment.plan) return { ok: false, reason: "plan" };
  if (metaPageCount !== payment.pageCount) return { ok: false, reason: "pageCount" };
  if (session.amount_total !== payment.amountYen) return { ok: false, reason: "amount" };
  if (metadata?.illustrationStyle !== payment.illustrationStyle)
    return { ok: false, reason: "style" };

  if (!isValidPaymentType(payment.type)) return { ok: false, reason: "type" };
  // Old initial-path sessions were created without metadata.type — treat absent as "initial"
  const metaType = metadata?.type ?? (payment.type === "initial" ? "initial" : undefined);
  if (metaType !== payment.type) return { ok: false, reason: "type" };

  if (payment.type === "regenerate" && metadata?.bookId !== payment.sourceBookId) {
    return { ok: false, reason: "sourceBook" };
  }

  if (!isCustomPlan(payment.plan) && !isValidPricingPlan(payment.plan)) {
    return { ok: false, reason: "plan" };
  }

  return { ok: true };
}
