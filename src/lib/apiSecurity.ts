import { NextResponse } from "next/server";
import { apiErrorText } from "./apiErrors";
import { DEFAULT_LOCALE, type SupportedLocale } from "./i18n";
import { isGeminiQuotaExceededError } from "./geminiQuota";

export const MAX_AUTHOR_NAME_LENGTH = 60;
export const MAX_SHELF_NAME_LENGTH = 80;
export const MAX_SHELF_DESCRIPTION_LENGTH = 500;
export const MAX_EMAIL_LENGTH = 254;

export type DateOnlyFieldResult =
  | { ok: true; value: Date | null }
  | { ok: false };

// Accepts "YYYY-MM-DD" (date input value). Empty / null / undefined mean "not set".
export function parseDateOnlyField(value: unknown): DateOnlyFieldResult {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }

  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { ok: false };
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(value)) {
    return { ok: false };
  }

  return { ok: true, value: parsed };
}

export function parseStringField(
  value: unknown,
  options: { maxLength: number }
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.length > options.maxLength) {
    return null;
  }

  return trimmed;
}

class RequestBodyTooLargeError extends Error {}

async function readLimitedJson(request: Request, maxBytes: number): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > maxBytes) {
    throw new RequestBodyTooLargeError();
  }
  if (!request.body) return null;

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new RequestBodyTooLargeError();
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

export async function readJsonObject(request: Request, maxBytes?: number): Promise<Record<string, unknown>> {
  try {
    const body = maxBytes === undefined ? await request.json() : await readLimitedJson(request, maxBytes);
    return body && typeof body === "object" && !Array.isArray(body) ? body : {};
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) throw error;
    return {};
  }
}

function isProductionLike(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

function isLoopbackUrl(url: URL): boolean {
  return url.hostname === "localhost" || url.hostname === "127.0.0.1";
}

function areOriginsEquivalent(candidateOrigin: string, expectedOrigin: string): boolean {
  if (candidateOrigin === expectedOrigin) {
    return true;
  }

  if (isProductionLike()) {
    return false;
  }

  try {
    const candidate = new URL(candidateOrigin);
    const expected = new URL(expectedOrigin);
    return (
      isLoopbackUrl(candidate) &&
      isLoopbackUrl(expected) &&
      candidate.protocol === expected.protocol &&
      candidate.port === expected.port
    );
  } catch {
    return false;
  }
}

export function assertSameOriginRequest(
  request: Request
): { ok: true } | { ok: false; status: 403 } {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
    return { ok: true };
  }

  const requestOrigin = new URL(request.url).origin;
  let expectedOrigin: string;
  try {
    const configuredBaseUrl = process.env.NEXT_PUBLIC_BASE_URL?.trim();
    expectedOrigin = new URL(configuredBaseUrl || request.url).origin;
  } catch {
    expectedOrigin = requestOrigin;
  }

  const allowedOrigins = [expectedOrigin];
  if (!isProductionLike()) {
    try {
      const configured = new URL(expectedOrigin);
      const current = new URL(requestOrigin);
      if (isLoopbackUrl(configured) && isLoopbackUrl(current)) {
        allowedOrigins.push(requestOrigin);
      }
    } catch {
      // Keep the configured origin as the only allowed origin.
    }
  }

  const isAllowedOrigin = (candidateOrigin: string) =>
    allowedOrigins.some((allowedOrigin) =>
      areOriginsEquivalent(candidateOrigin, allowedOrigin)
    );

  const origin = request.headers.get("origin");
  if (origin) {
    return isAllowedOrigin(origin)
      ? { ok: true }
      : { ok: false, status: 403 };
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return isAllowedOrigin(new URL(referer).origin)
        ? { ok: true }
        : { ok: false, status: 403 };
    } catch {
      return { ok: false, status: 403 };
    }
  }

  if (!process.env.NEXT_PUBLIC_BASE_URL?.trim()) {
    if (
      requestOrigin === "http://localhost" ||
      requestOrigin.startsWith("http://localhost:") ||
      requestOrigin === "http://127.0.0.1" ||
      requestOrigin.startsWith("http://127.0.0.1:")
    ) {
      return { ok: true };
    }
  }

  return { ok: false, status: 403 };
}

export function sameOriginError(locale: SupportedLocale = DEFAULT_LOCALE) {
  return NextResponse.json(
    { success: false, error: apiErrorText(locale, "common.invalidRequest") },
    { status: 403 }
  );
}

export function internalServerError(
  error: unknown,
  context: string,
  locale: SupportedLocale = DEFAULT_LOCALE
) {
  if (error instanceof RequestBodyTooLargeError) {
    return NextResponse.json(
      { success: false, error: apiErrorText(locale, "common.invalidRequest") },
      { status: 413 }
    );
  }
  if (isGeminiQuotaExceededError(error)) {
    // Review 2026-09-02, F-2: the daily AI budget is a known, temporary state —
    // tell the user plainly instead of a generic "contact support" 500.
    console.error(`[${context}] Gemini daily quota exceeded`);
    return NextResponse.json(
      { success: false, error: apiErrorText(locale, "common.aiQuotaExceeded") },
      { status: 503, headers: { "Retry-After": "3600" } }
    );
  }
  console.error(`[${context}]`, error);
  return NextResponse.json(
    {
      success: false,
      error: apiErrorText(locale, "common.internalError"),
    },
    { status: 500 }
  );
}
