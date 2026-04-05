import type { IllustrationStyle } from "@/types";

// cuid format: starts with 'c', followed by lowercase alphanumeric
const CUID_PATTERN = /^c[a-z0-9]{20,30}$/;

export function isValidId(id: string): boolean {
  return CUID_PATTERN.test(id);
}

const VALID_STYLES: IllustrationStyle[] = ["watercolor", "storybook", "showa_retro"];

export function isValidIllustrationStyle(style: string): style is IllustrationStyle {
  return VALID_STYLES.includes(style as IllustrationStyle);
}

export const MAX_CONTENT_LENGTH = 500;
export const MIN_CONTENT_LENGTH = 1;
