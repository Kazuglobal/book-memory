import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { isValidUuid } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";
import { checkShareViewRateLimit, getClientKey } from "@/lib/rateLimit";
import { deserializeShelfGroups } from "@/lib/shelfGroups";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ joinToken: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    // Review 2026-09-02, A-2: join tokens are bearer credentials; cap lookups
    // per client like the other public share/shelf reads.
    const rateLimit = await checkShareViewRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.tooManyRequests") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const { joinToken } = await params;
    if (!isValidUuid(joinToken)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    const shelf = await prisma.shelf.findUnique({
      where: { joinToken },
    });

    if (!shelf) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        shelf: {
          id: shelf.id,
          name: shelf.name,
          groups: deserializeShelfGroups(shelf.groupsJson),
          joinToken: shelf.joinToken,
        },
      },
    });
  } catch (error) {
    return internalServerError(error, "api.shelves.join.GET", locale);
  }
}
