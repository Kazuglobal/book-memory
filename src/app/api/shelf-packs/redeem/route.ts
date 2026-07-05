import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditInterview } from "@/lib/interviewOwnership";
import { createBookOwnerCookie } from "@/lib/bookOwnership";
import { claimShelfPackSeat, returnShelfPackSeat } from "@/lib/shelfPack";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";
import { isValidId, isValidIllustrationStyle } from "@/lib/validation";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { checkCheckoutRateLimit, getClientKey } from "@/lib/rateLimit";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

// 施策5: まとめ払いシートの消費。参加者は Stripe を通らず、
// シェルフの支払い済みパックから1シートを使って絵本を生成する。
// Payment 行（amountYen=0, shelfPackId 付き）を作ることで、既存の
// 生成・返金・監視パイプラインをそのまま流用する。
export async function POST(request: Request) {
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    const rateLimit = await checkCheckoutRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "試行回数が多すぎます。少し待ってから再度お試しください" },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonObject(request);
    const interviewId = typeof body.interviewId === "string" ? body.interviewId : "";
    const illustrationStyle =
      typeof body.illustrationStyle === "string" ? body.illustrationStyle : "";

    if (!isValidId(interviewId)) {
      return NextResponse.json(
        { success: false, error: "無効なインタビューIDです" },
        { status: 400 }
      );
    }

    if (!isValidIllustrationStyle(illustrationStyle)) {
      return NextResponse.json(
        { success: false, error: "無効なイラストスタイルです" },
        { status: 400 }
      );
    }

    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      select: { id: true, status: true, shelfId: true, ownerTokenSalt: true },
    });

    if (!interview) {
      return NextResponse.json(
        { success: false, error: "インタビューが見つかりません" },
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
        { success: false, error: "インタビューが見つかりません" },
        { status: 404 }
      );
    }

    if (interview.status !== "completed") {
      return NextResponse.json(
        { success: false, error: "インタビューが完了していません" },
        { status: 400 }
      );
    }

    if (!interview.shelfId) {
      return NextResponse.json(
        { success: false, error: "この絵本はまとめ払いの対象ではありません" },
        { status: 400 }
      );
    }

    const existingPayment = await prisma.payment.findFirst({
      where: { interviewId, status: { in: ["pending", "paid"] } },
    });

    if (existingPayment) {
      if (existingPayment.status === "paid" && existingPayment.bookId) {
        return NextResponse.json({
          success: true,
          data: { bookId: existingPayment.bookId },
        });
      }
      return NextResponse.json(
        { success: false, error: "すでに決済処理中です" },
        { status: 400 }
      );
    }

    const seat = await claimShelfPackSeat(interview.shelfId);
    if (!seat) {
      return NextResponse.json(
        { success: false, error: "利用できるまとめ払いの残り枠がありません" },
        { status: 409 }
      );
    }

    let paymentId: string;
    try {
      const payment = await prisma.payment.create({
        data: {
          interviewId,
          email: seat.email,
          type: "initial",
          illustrationStyle,
          plan: seat.plan,
          pageCount: seat.pageCount,
          amountYen: 0,
          stripeSessionId: `shelfpack_${randomUUID()}`,
          status: "pending",
          shelfPackId: seat.packId,
        },
      });
      paymentId = payment.id;
    } catch (error) {
      // 同時リクエストが部分ユニークインデックスに弾かれた場合はシートを戻す
      await returnShelfPackSeat(seat.packId);
      if (isUniqueConstraintError(error)) {
        return NextResponse.json(
          { success: false, error: "すでに決済処理中です" },
          { status: 409 }
        );
      }
      throw error;
    }

    const bookId = await processPaymentAndGenerateBook({
      paymentId,
      stripePaymentIntentId: null,
      interviewId,
      illustrationStyle,
      plan: seat.plan,
      pageCount: seat.pageCount,
      type: "initial",
    });

    if (!bookId) {
      return NextResponse.json(
        { success: false, error: "絵本の生成を開始できませんでした。時間をおいて再度お試しください" },
        { status: 500 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { ownerTokenSalt: true },
    });

    const response = NextResponse.json({
      success: true,
      data: { bookId },
    });

    if (book?.ownerTokenSalt) {
      const ownerCookie = createBookOwnerCookie(bookId, book.ownerTokenSalt);
      response.cookies.set(ownerCookie.name, ownerCookie.value, ownerCookie.options);
    }

    return response;
  } catch (error) {
    return internalServerError(error, "api.shelfPacks.redeem.POST");
  }
}
