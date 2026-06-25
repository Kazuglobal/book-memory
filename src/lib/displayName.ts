"use client";

import { safeGetLocalStorage, safeSetLocalStorage } from "@/lib/browserStorage";

const DISPLAY_NAME_STORAGE_KEY = "ehon_display_name";

export function getStoredDisplayName(): string {
  return safeGetLocalStorage(DISPLAY_NAME_STORAGE_KEY) ?? "";
}

export function storeDisplayName(name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  safeSetLocalStorage(DISPLAY_NAME_STORAGE_KEY, trimmed);
}
