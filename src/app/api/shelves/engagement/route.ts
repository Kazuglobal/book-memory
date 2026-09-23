import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import {
  checkShareEngagementRateLimit,
  getClientKey,
} from "@/lib/rateLimit";
import { isValidUuid } from "@/lib/validation";

type ShelfEngagementEventType = "join_cta_click" | "interview_started";

const EVENT_TYPES = new Set<ShelfEngagementEventType>([
  "join_cta_click",
  "interview_started",
]);

function parseOptionalLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;

  // Review 2026-09-02, A-3: labels are logged, so drop control characters
  // (CR/LF etc.) that could forge extra log lines.
  const trimmed = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim();
  if (!trimmed) return null;

  return trimmed.slice(0, 80);
}

export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const rateLimit = await checkShareEngagementRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.tooManyEngagements") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonObject(request);
    const eventType =
      typeof body.eventType === "string" && EVENT_TYPES.has(body.eventType as ShelfEngagementEventType)
        ? (body.eventType as ShelfEngagementEventType)
        : null;
    const shareUuid = typeof body.shareUuid === "string" ? body.shareUuid.trim() : "";
    const joinToken = typeof body.joinToken === "string" ? body.joinToken.trim() : "";
    const location = parseOptionalLabel(body.location);
    const source = parseOptionalLabel(body.source);

    if (!eventType) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.invalidEngagementType") },
        { status: 400 }
      );
    }

    const where =
      shareUuid && isValidUuid(shareUuid)
        ? { shareUuid }
        : joinToken && isValidUuid(joinToken)
          ? { joinToken }
          : null;

    if (!where) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    const shelf = await prisma.shelf.findUnique({
      where,
      select: { id: true },
    });

    if (!shelf) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    console.info("[shelf.engagement]", {
      eventType,
      shelfId: shelf.id,
      location,
      source,
      at: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      data: { eventType },
    });
  } catch (error) {
    return internalServerError(error, "api.shelves.engagement.POST", locale);
  }
}
