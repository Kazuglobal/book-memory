import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { prisma } from "@/lib/prisma";
import { isValidId } from "@/lib/validation";
import { assertCanEditInterview } from "@/lib/interviewOwnership";
import { internalServerError } from "@/lib/apiSecurity";
import { bookAssetStorage } from "@/lib/storage";
import { parseInterviewPreviewStorageKey } from "@/lib/storage/storageKey";

// 施策3: 表紙プレビュー画像の配信。所有者クッキーを毎回検証し、
// 静的配信は行わない（SEC-007 と同方針）。
export async function GET(
  request: Request,
  { params }: { params: Promise<{ interviewId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { interviewId } = await params;

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      select: { ownerTokenSalt: true },
    });

    if (!interview?.ownerTokenSalt) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.notFound") },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditInterview(
      request,
      interviewId,
      interview.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.notFound") },
        { status: 404 }
      );
    }

    const preview = await prisma.interview.findUnique({
      where: { id: interviewId },
      select: { previewStorageKey: true },
    });

    if (!preview?.previewStorageKey) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.notFound") },
        { status: 404 }
      );
    }
    const parsedStorageKey = parseInterviewPreviewStorageKey(preview.previewStorageKey);
    if (!parsedStorageKey || parsedStorageKey.interviewId !== interviewId) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.notFound") },
        { status: 404 }
      );
    }

    const image = await bookAssetStorage.readPageImage(preview.previewStorageKey);
    if (!image) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "preview.notFound") },
        { status: 404 }
      );
    }

    return new NextResponse(Buffer.from(image.bytes), {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return internalServerError(error, "api.interviewPreviewImage.GET", locale);
  }
}
