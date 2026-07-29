import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { findPublicShareBook, hashEngagementVisitorId } from "@/lib/bookEngagement";
import { LikeRequestSchema } from "@/lib/schemas";
import { isValidUuid } from "@/lib/validation";
import { checkShareLikeRateLimit, getClientKey } from "@/lib/rateLimit";

export async function PUT(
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

    const parsed = LikeRequestSchema.safeParse(await readJsonObject(request));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.invalidLikePayload") },
        { status: 400 }
      );
    }

    const rateLimit = await checkShareLikeRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.tooManyLikeUpdates") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const publicShare = await findPublicShareBook(uuid, locale);
    if (!publicShare.ok) {
      return NextResponse.json(
        { success: false, error: publicShare.error },
        { status: publicShare.status }
      );
    }

    const visitorIdHash = hashEngagementVisitorId(parsed.data.visitorId);
    if (parsed.data.liked) {
      await prisma.bookLike.upsert({
        where: {
          bookId_visitorIdHash: {
            bookId: publicShare.bookId,
            visitorIdHash,
          },
        },
        update: {},
        create: {
          bookId: publicShare.bookId,
          visitorIdHash,
        },
      });
    } else {
      await prisma.bookLike.deleteMany({
        where: {
          bookId: publicShare.bookId,
          visitorIdHash,
        },
      });
    }

    const likeCount = await prisma.bookLike.count({
      where: { bookId: publicShare.bookId },
    });

    return NextResponse.json({
      success: true,
      data: {
        likeCount,
        viewerLiked: parsed.data.liked,
      },
    });
  } catch (error) {
    return internalServerError(error, "api.share.like.PUT", locale);
  }
}
