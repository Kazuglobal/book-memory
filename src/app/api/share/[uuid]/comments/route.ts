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
import { findPublicShareBook, toCommentResponse } from "@/lib/bookEngagement";
import { CommentRequestSchema } from "@/lib/schemas";
import { moderateShareComment } from "@/lib/geminiText";
import { isValidUuid } from "@/lib/validation";
import { checkShareCommentRateLimit, getClientKey } from "@/lib/rateLimit";
import { ANONYMOUS_COMMENT_AUTHOR } from "@/lib/commentAuthor";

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

    const parsed = CommentRequestSchema.safeParse(await readJsonObject(request));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.commentTooLong") },
        { status: 400 }
      );
    }

    const rateLimit = await checkShareCommentRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.tooManyComments") },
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

    // 表示名もコメントと一緒に公開されるので、同じ 1 回の判定に含める。
    const displayName = parsed.data.displayName || undefined;

    let moderation: { allowed: boolean };
    try {
      // 表示名が空ならプロンプトは従来とバイト単位で同一（prompts.ts 側で保証）。
      moderation = await moderateShareComment(parsed.data.body, locale, displayName);
    } catch (error) {
      console.error("[commentModeration]", error);
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "share.commentModerationFailed"),
        },
        { status: 503 }
      );
    }

    if (!moderation.allowed) {
      // 表示名も判定対象なので、名前が原因のこともあると伝える（10b-3）。
      const errorKey = displayName
        ? "share.commentOrNameRejected"
        : "share.commentRejected";
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, errorKey) },
        { status: 400 }
      );
    }

    const comment = await prisma.bookComment.create({
      data: {
        bookId: publicShare.bookId,
        displayName: displayName ?? ANONYMOUS_COMMENT_AUTHOR,
        body: parsed.data.body,
      },
      select: {
        id: true,
        displayName: true,
        body: true,
        createdAt: true,
      },
    });

    const commentCount = await prisma.bookComment.count({
      where: { bookId: publicShare.bookId },
    });

    return NextResponse.json({
      success: true,
      data: {
        comment: toCommentResponse(comment),
        commentCount,
      },
    });
  } catch (error) {
    return internalServerError(error, "api.share.comments.POST", locale);
  }
}
