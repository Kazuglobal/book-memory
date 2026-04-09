import { ILLUSTRATION_STYLES, PRICING_PLANS } from "./constants";
import type { IllustrationStyle } from "./constants";
import type { PricingPlan } from "./constants";

// cuid format: starts with 'c', followed by lowercase alphanumeric
const CUID_PATTERN = /^c[a-z0-9]{20,30}$/;

export function isValidId(id: string): boolean {
  return CUID_PATTERN.test(id);
}

export function isValidIllustrationStyle(
  style: string
): style is IllustrationStyle {
  return style in ILLUSTRATION_STYLES;
}

export function isValidPricingPlan(plan: string): plan is PricingPlan {
  return plan in PRICING_PLANS;
}

export const MAX_CONTENT_LENGTH = 500;
export const MIN_CONTENT_LENGTH = 1;
