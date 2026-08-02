import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { findPublicShareBook } from "@/lib/bookEngagement";
import { isValidUuid } from "@/lib/validation";
import { checkShareLikeRateLimit, getClientKey } from "@/lib/rateLimit";

const MAX_REPORT_REASON_LENGTH = 500;

// S-M2: viewer-facing "report" for a public shared book. LLM moderation runs
// before content is published, but a prompt-injection could slip inappropriate
// text through; this gives every viewer a way to flag it. The report is recorded
// as an operational [ALERT] (same pattern as the shelf-pack / cron alerts) for
// an operator to review and unpublish. No new table (avoids a migration); a
// persisted queue + operator email are easy follow-ups.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ uuid: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const { uuid } = await params;
    if (!isValidUuid(uuid)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.notFound") },
        { status: 404 }
      );
    }

    const rateLimit = await checkShareLikeRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.tooManyReports") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonObject(request);
    const reason =
      typeof body.reason === "string"
        ? body.reason.trim().slice(0, MAX_REPORT_REASON_LENGTH)
        : "";

    // Only accept reports for a genuinely public, live share (mirrors like/comment).
    const publicShare = await findPublicShareBook(uuid, locale);
    if (!publicShare.ok) {
      return NextResponse.json(
        { success: false, error: publicShare.error },
        { status: publicShare.status }
      );
    }

    console.warn(
      `[ALERT][content_report] shareUuid=${uuid} bookId=${publicShare.bookId}` +
        (reason ? ` reason=${JSON.stringify(reason)}` : "")
    );

    return NextResponse.json({
      success: true,
      data: { message: apiErrorText(locale, "share.reportReceived") },
    });
  } catch (error) {
    return internalServerError(error, "api.share.report.POST", locale);
  }
}
