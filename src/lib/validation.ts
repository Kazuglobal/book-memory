import { ILLUSTRATION_STYLES, PRICING_PLANS } from "./constants";
import type { IllustrationStyle } from "./constants";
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

export const MAX_CONTENT_LENGTH = 500;
export const MIN_CONTENT_LENGTH = 1;

export const MAX_PAGE_TEXT_LENGTH = 180;
export const MAX_PAGE_NARRATION_LENGTH = 240;
export const MAX_TITLE_LENGTH = 30;
