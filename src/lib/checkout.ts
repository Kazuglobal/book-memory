import { PRICING_PLANS } from "./constants";
import type { PricingPlan } from "./constants";
import { isValidId, isValidIllustrationStyle, isValidPricingPlan } from "./validation";
import type { CheckoutRequest } from "@/types";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCheckoutRequest(
  params: CheckoutRequest
): { valid: boolean; error?: string } {
  const checkoutType = params.type ?? "initial";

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

  if (!params.plan || !isValidPricingPlan(params.plan)) {
    return { valid: false, error: "無効なプランです" };
  }

  if (!params.email || !EMAIL_PATTERN.test(params.email)) {
    return { valid: false, error: "有効なメールアドレスを入力してください" };
  }

  return { valid: true };
}

export function getPageCountForPlan(plan: string): number | null {
  if (!isValidPricingPlan(plan)) return null;
  return PRICING_PLANS[plan as PricingPlan].pages;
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
