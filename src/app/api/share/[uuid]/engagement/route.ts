import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { internalServerError } from "@/lib/apiSecurity";
import {
  findPublicShareBook,
  hashEngagementVisitorId,
  toCommentResponse,
} from "@/lib/bookEngagement";
import { EngagementQuerySchema } from "@/lib/schemas";
import { canModerateBookComments } from "@/lib/shareCommentModeration";
import { isValidUuid } from "@/lib/validation";
import { checkShareEngagementRateLimit, getClientKey } from "@/lib/rateLimit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ uuid: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { uuid } = await params;
    if (!isValidUuid(uuid)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.notFound") },
        { status: 404 }
      );
    }

    const parsed = EngagementQuerySchema.safeParse({
      visitorId: new URL(request.url).searchParams.get("visitorId") ?? "",
    });

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.invalidViewerId") },
        { status: 400 }
      );
    }

    const rateLimit = await checkShareEngagementRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.tooManyAccesses") },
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
    const [likeCount, commentCount, viewerLike, comments, canModerate] = await Promise.all([
      prisma.bookLike.count({ where: { bookId: publicShare.bookId } }),
      prisma.bookComment.count({ where: { bookId: publicShare.bookId } }),
      prisma.bookLike.findUnique({
        where: {
          bookId_visitorIdHash: {
            bookId: publicShare.bookId,
            visitorIdHash,
          },
        },
        select: { id: true },
      }),
      prisma.bookComment.findMany({
        where: { bookId: publicShare.bookId },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          displayName: true,
          body: true,
          createdAt: true,
        },
      }),
      canModerateBookComments(request, publicShare.bookId),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        likeCount,
        commentCount,
        viewerLiked: Boolean(viewerLike),
        comments: comments.map(toCommentResponse),
        canModerate,
      },
    });
  } catch (error) {
    return internalServerError(error, "api.share.engagement.GET", locale);
  }
}
