"use client";

import { useEffect, useState } from "react";
import type { UsdPerJpyRate } from "@/lib/fxRate";

// One request per page load, shared by every price on the page.
let pending: Promise<UsdPerJpyRate | null> | null = null;

function loadRate(): Promise<UsdPerJpyRate | null> {
  if (!pending) {
    pending = fetch("/api/fx-rate", { headers: { Accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { data?: UsdPerJpyRate | null } | null) => body?.data ?? null)
      .catch(() => null)
      .then((rate) => {
        // A failed load may succeed on the next page; keep only good answers.
        if (!rate) pending = null;
        return rate;
      });
  }
  return pending;
}

/**
 * The JPY→USD reference rate for approximate dollar amounts. Only fetched when
 * `enabled` (English screens); null until loaded and whenever it is unavailable.
 */
export function useUsdPerJpy(enabled: boolean): UsdPerJpyRate | null {
  const [rate, setRate] = useState<UsdPerJpyRate | null>(null);

  useEffect(() => {
    if (!enabled || typeof fetch !== "function") return;
    let active = true;
    loadRate().then((value) => {
      if (active) setRate(value);
    });
    return () => {
      active = false;
    };
  }, [enabled]);

  return enabled ? rate : null;
}

export function resetUsdPerJpyForTests(): void {
  pending = null;
}
