import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { assertSameOriginRequest, sameOriginError } from "@/lib/apiSecurity";

/**
 * Legacy single-image cover preview endpoint — retired in favor of the free
 * 2-page mini-book flow (`POST /api/books/free`). Returning 410 Gone prevents
 * callers from burning an extra un-reused Gemini image call outside the
 * Turnstile + 300/day free-book cap.
 */
export async function POST(
  request: Request,
  _context: { params: Promise<{ interviewId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  const sameOrigin = assertSameOriginRequest(request);
  if (!sameOrigin.ok) return sameOriginError(locale);

  return NextResponse.json(
    { success: false, error: apiErrorText(locale, "preview.deprecated") },
    { status: 410 }
  );
}
