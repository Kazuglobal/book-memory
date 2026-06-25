import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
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

const COMMENT_REJECTED_MESSAGE =
  "あたたかい言葉に直してもう一度送ってください";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ uuid: string }> }
) {
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    const { uuid } = await params;
    if (!isValidUuid(uuid)) {
      return NextResponse.json(
        { success: false, error: "共有リンクが見つかりません" },
        { status: 404 }
      );
    }

    const parsed = CommentRequestSchema.safeParse(await readJsonObject(request));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "コメントは160文字以内で入力してください" },
        { status: 400 }
      );
    }

    const rateLimit = await checkShareCommentRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "コメントの送信回数が多すぎます。少し待ってから再度お試しください" },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const publicShare = await findPublicShareBook(uuid);
    if (!publicShare.ok) {
      return NextResponse.json(
        { success: false, error: publicShare.error },
        { status: publicShare.status }
      );
    }

    let moderation: { allowed: boolean };
    try {
      moderation = await moderateShareComment(parsed.data.body);
    } catch (error) {
      console.error("[commentModeration]", error);
      return NextResponse.json(
        {
          success: false,
          error: "コメントの確認に失敗しました。少し待ってから再度お試しください",
        },
        { status: 503 }
      );
    }

    if (!moderation.allowed) {
      return NextResponse.json(
        { success: false, error: COMMENT_REJECTED_MESSAGE },
        { status: 400 }
      );
    }

    const comment = await prisma.bookComment.create({
      data: {
        bookId: publicShare.bookId,
        displayName: parsed.data.displayName || "匿名",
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
    return internalServerError(error, "api.share.comments.POST");
  }
}
