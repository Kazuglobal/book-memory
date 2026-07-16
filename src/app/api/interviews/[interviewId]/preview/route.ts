import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateCoverPreview } from "@/lib/coverPreview";
import { isValidId, isValidIllustrationStyle } from "@/lib/validation";
import { ensureInterviewOwnerAccess } from "@/lib/interviewOwnership";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import {
  checkInterviewPreviewRateLimit,
  getClientKey,
} from "@/lib/rateLimit";
import type { TurnData } from "@/types";

// 施策3: 決済前の表紙無料プレビュー。
// インタビュー1件につき1回のみ生成できる（DB側の previewGeneratedAt でガード）。
export async function POST(
  request: Request,
  { params }: { params: Promise<{ interviewId: string }> }
) {
  try {
    const { interviewId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const body = await readJsonObject(request);
    const style = typeof body.style === "string" ? body.style : "";

    if (!isValidIllustrationStyle(style)) {
      return NextResponse.json(
        { success: false, error: "無効なイラストスタイルです" },
        { status: 400 }
      );
    }

    const rateLimit = await checkInterviewPreviewRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "プレビューの生成回数が多すぎます。少し待ってから再度お試しください" },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      include: { turns: { orderBy: { turnIndex: "asc" } } },
    });

    if (!interview) {
      return NextResponse.json(
        { success: false, error: "インタビューが見つかりません" },
        { status: 404 }
      );
    }

    const access = await ensureInterviewOwnerAccess(
      request,
      interviewId,
      interview.ownerTokenSalt
    );

    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: "インタビューが見つかりません" },
        { status: 404 }
      );
    }

    if (interview.status !== "completed") {
      return NextResponse.json(
        { success: false, error: "インタビュー完了後にプレビューを作成できます" },
        { status: 400 }
      );
    }

    if (interview.previewGeneratedAt && interview.previewImage) {
      return NextResponse.json({
        success: true,
        data: { alreadyGenerated: true, style: interview.previewStyle },
      });
    }

    // Claim before calling Gemini. This conditional update is the single
    // concurrency guard for the interview: it succeeds only when no preview has
    // been claimed yet, or when a prior claim is stale (older than 10 min) and
    // left no image behind — i.e. a crashed worker to reclaim. A concurrent
    // request that has already claimed (but not yet stored an image) fails this
    // update and gets the 409 below, so no separate pre-check is needed.
    const staleClaimBefore = new Date(Date.now() - 10 * 60 * 1000);
    const claimAt = new Date();
    const claim = await prisma.interview.updateMany({
      where: {
        id: interviewId,
        OR: [
          { previewGeneratedAt: null },
          { previewGeneratedAt: { lt: staleClaimBefore }, previewImage: null },
        ],
      },
      data: { previewGeneratedAt: claimAt },
    });

    if (claim.count === 0) {
      return NextResponse.json(
        { success: false, error: "プレビューを生成中です。少し待ってから再度お試しください" },
        { status: 409 }
      );
    }

    const turns: TurnData[] = interview.turns.map((t) => ({
      id: t.id,
      turnIndex: t.turnIndex,
      role: t.role as "assistant" | "user",
      content: t.content,
    }));

    let preview;
    try {
      preview = await generateCoverPreview(turns, style);
    } catch (error) {
      console.error("[api.interviewPreview.POST] generation failed:", error);
      await prisma.interview.updateMany({
        where: { id: interviewId, previewGeneratedAt: claimAt, previewImage: null },
        data: { previewGeneratedAt: null, previewStyle: null },
      });
      return NextResponse.json(
        { success: false, error: "プレビューの生成に失敗しました。少し時間をおいてお試しください" },
        { status: 502 }
      );
    }

    const stored = await prisma.interview.updateMany({
      where: { id: interviewId, previewGeneratedAt: claimAt, previewImage: null },
      data: {
        previewImage: Buffer.from(preview.bytes),
        previewStyle: style,
      },
    });

    return NextResponse.json({
      success: true,
      data: { alreadyGenerated: stored.count === 0, style },
    });
  } catch (error) {
    return internalServerError(error, "api.interviewPreview.POST");
  }
}
