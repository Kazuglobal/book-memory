"use client";

import { safeGetLocalStorage, safeSetLocalStorage } from "@/lib/browserStorage";

export type ReaderFontSize = "small" | "medium" | "large";

const READER_FONT_SIZE_STORAGE_KEY = "ehon_reader_font_size";

export const READER_FONT_SIZES: ReaderFontSize[] = ["small", "medium", "large"];

export const READER_FONT_SIZE_LABELS: Record<ReaderFontSize, string> = {
  small: "小",
  medium: "中",
  large: "大",
};

// Applied to the page-body <p> elements; "medium" keeps the existing default.
export const READER_FONT_SIZE_TEXT_CLASSNAMES: Record<ReaderFontSize, string> = {
  small: "reader-font-size--small",
  medium: "",
  large: "reader-font-size--large",
};

function isReaderFontSize(value: string): value is ReaderFontSize {
  return (READER_FONT_SIZES as string[]).includes(value);
}

export function getStoredReaderFontSize(): ReaderFontSize {
  const stored = safeGetLocalStorage(READER_FONT_SIZE_STORAGE_KEY);
  return stored && isReaderFontSize(stored) ? stored : "medium";
}

export function storeReaderFontSize(size: ReaderFontSize): void {
  safeSetLocalStorage(READER_FONT_SIZE_STORAGE_KEY, size);
}
