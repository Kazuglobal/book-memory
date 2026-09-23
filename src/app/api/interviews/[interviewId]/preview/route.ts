import { NextResponse } from "next/server";
import { isGeminiQuotaExceededError } from "@/lib/geminiQuota";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { prisma } from "@/lib/prisma";
import { generateCoverPreview } from "@/lib/coverPreview";
import { DEFAULT_LOCALE } from "@/lib/i18n";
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
import { randomUUID } from "node:crypto";
import { bookAssetStorage } from "@/lib/storage";

// 施策3: 決済前の表紙無料プレビュー。
// インタビュー1件につき1回のみ生成できる（DB側の previewGeneratedAt でガード）。
export async function POST(
  request: Request,
  { params }: { params: Promise<{ interviewId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { interviewId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const body = await readJsonObject(request);
    const style = typeof body.style === "string" ? body.style : "";

    if (!isValidIllustrationStyle(style)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidIllustrationStyle") },
        { status: 400 }
      );
    }

    const rateLimit = await checkInterviewPreviewRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.tooManyGenerations") },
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
        { success: false, error: apiErrorText(locale, "interview.notFound") },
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
        { success: false, error: apiErrorText(locale, "interview.notFound") },
        { status: 404 }
      );
    }

    if (interview.status !== "completed") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.interviewNotCompleted") },
        { status: 400 }
      );
    }

    if (interview.previewGeneratedAt && interview.previewStorageKey) {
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
          { previewGeneratedAt: { lt: staleClaimBefore }, previewStorageKey: null },
        ],
      },
      data: { previewGeneratedAt: claimAt },
    });

    if (claim.count === 0) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.inProgress") },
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
      // ja（既定）は従来どおり 2 引数のまま呼ぶ: locale 省略時の挙動を
      // バイト単位で従来と同一に保つ。
      preview =
        locale === DEFAULT_LOCALE
          ? await generateCoverPreview(turns, style)
          : await generateCoverPreview(turns, style, locale);
    } catch (error) {
      console.error("[api.interviewPreview.POST] generation failed:", error);
      await prisma.interview.updateMany({
        where: { id: interviewId, previewGeneratedAt: claimAt, previewStorageKey: null },
        data: { previewGeneratedAt: null, previewStyle: null },
      });
      if (isGeminiQuotaExceededError(error)) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "common.aiQuotaExceeded") },
          { status: 503, headers: { "Retry-After": "3600" } }
        );
      }
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.generationFailed") },
        { status: 502 }
      );
    }

    const saved = await bookAssetStorage.saveInterviewPreviewImage({
      interviewId,
      previewId: randomUUID(),
      bytes: preview.bytes,
      contentType: "image/png",
    });

    let stored;
    try {
      stored = await prisma.interview.updateMany({
        where: {
          id: interviewId,
          previewGeneratedAt: claimAt,
          previewStorageKey: null,
        },
        data: {
          previewStorageKey: saved.storageKey,
          previewStyle: style,
        },
      });
    } catch (error) {
      await bookAssetStorage.deleteInterviewPreviewImage(saved.storageKey);
      throw error;
    }

    if (stored.count === 0) {
      await bookAssetStorage.deleteInterviewPreviewImage(saved.storageKey);
    }

    return NextResponse.json({
      success: true,
      data: { alreadyGenerated: stored.count === 0, style },
    });
  } catch (error) {
    return internalServerError(error, "api.interviewPreview.POST", locale);
  }
}
