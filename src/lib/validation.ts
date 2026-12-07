import {
  ILLUSTRATION_STYLES,
  PRICING_PLANS,
  CUSTOM_PLAN_CONFIG,
  FREE_BOOK_PAGES,
  isCustomPlan,
} from "./constants";
import type { IllustrationStyle, CheckoutPlan } from "./constants";
import type { PricingPlan } from "./constants";

// cuid format: starts with 'c', followed by lowercase alphanumeric
const CUID_PATTERN = /^c[a-z0-9]{20,30}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidId(id: string): boolean {
  return CUID_PATTERN.test(id);
}

export function isValidUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function isValidIllustrationStyle(
  style: string
): style is IllustrationStyle {
  return style in ILLUSTRATION_STYLES;
}

export function isValidPricingPlan(plan: string): plan is PricingPlan {
  return plan in PRICING_PLANS;
}

export function isValidCheckoutPlan(plan: string): plan is CheckoutPlan {
  return isValidPricingPlan(plan) || isCustomPlan(plan);
}

export function isValidCustomPageCount(n: unknown): n is number {
  return (
    typeof n === "number" &&
    Number.isInteger(n) &&
    n >= CUSTOM_PLAN_CONFIG.minPages &&
    n <= CUSTOM_PLAN_CONFIG.maxPages
  );
}

/** Accept the free mini-book, fixed-price plans, and the extended custom plan. */
export function isValidBookPageCount(n: unknown): n is number {
  return (
    typeof n === "number" &&
    Number.isInteger(n) &&
    (n === FREE_BOOK_PAGES ||
      Object.values(PRICING_PLANS).some((plan) => plan.pages === n) ||
      isValidCustomPageCount(n))
  );
}

export type PaymentType = "initial" | "regenerate";

export function isValidPaymentType(t: string | null | undefined): t is PaymentType {
  return t === "initial" || t === "regenerate";
}

export const MAX_CONTENT_LENGTH = 500;
export const MIN_CONTENT_LENGTH = 1;

export const MAX_PAGE_TEXT_LENGTH = 400;
export const MAX_IMAGE_PROMPT_LENGTH = 2000;
export const MAX_TITLE_LENGTH = 30;
export const MAX_COMMENT_BODY_LENGTH = 160;
export const MAX_COMMENT_DISPLAY_NAME_LENGTH = 24;
