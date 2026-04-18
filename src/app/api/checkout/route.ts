import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/appConfig";
import { getStripe, getStripePrices } from "@/lib/stripe";
import { PRICING_PLANS } from "@/lib/constants";
import { validateCheckoutRequest, getPageCountForPlan } from "@/lib/checkout";
import type { PricingPlan } from "@/lib/constants";
import type { CheckoutRequest } from "@/types";

function getCheckoutErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";

  if (
    /No such price:/i.test(message) &&
    /similar object exists in (test|live) mode/i.test(message)
  ) {
    return "Stripeの設定が本番/テスト環境で一致していません。STRIPE_SECRET_KEY と STRIPE_PRICE_* を同じモードでそろえてください。";
  }

  return message;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CheckoutRequest;

    const validation = validateCheckoutRequest(body);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }

    const checkoutType = body.type ?? "initial";
    const { illustrationStyle, plan, email } = body;
    const planKey = plan as PricingPlan;
    const pageCount = getPageCountForPlan(plan)!;
    const priceId = getStripePrices()[planKey];
    const stripe = getStripe();
    const baseUrl = getBaseUrl(request.url);
    let interviewId: string;
    let successUrl = `${baseUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`;
    let cancelUrl: string;
    let sessionMetadata: Record<string, string>;
    let paymentData: {
      interviewId: string;
      email: string;
      type: string;
      illustrationStyle: string;
      plan: string;
      pageCount: number;
      amountYen: number;
      stripeSessionId?: string;
      status: "pending";
      sourceBookId?: string;
    };

    if (checkoutType === "regenerate") {
      const sourceBookId = body.bookId!;
      const sourceBook = await prisma.book.findUnique({
        where: { id: sourceBookId },
        select: { id: true, interviewId: true, status: true },
      });

      if (!sourceBook) {
        return NextResponse.json(
          { success: false, error: "再生成元の絵本が見つかりません" },
          { status: 404 }
        );
      }

      interviewId = sourceBook.interviewId;
      cancelUrl = `${baseUrl}/book/${sourceBookId}`;
      successUrl = `${successUrl}&regen=true`;

      const existingPayment = await prisma.payment.findFirst({
        where: {
          sourceBookId,
          type: "regenerate",
          status: { in: ["pending", "paid"] },
        },
      });

      if (existingPayment) {
        return NextResponse.json(
          { success: false, error: "すでに再生成の決済処理中です" },
          { status: 400 }
        );
      }

      sessionMetadata = {
        interviewId,
        illustrationStyle,
        plan,
        pageCount: String(pageCount),
        type: "regenerate",
        bookId: sourceBookId,
      };
      paymentData = {
        interviewId,
        email,
        type: "regenerate",
        illustrationStyle,
        plan,
        pageCount,
        amountYen: PRICING_PLANS[planKey].priceYen,
        status: "pending",
        sourceBookId,
      };
    } else {
      interviewId = body.interviewId!;
      cancelUrl = `${baseUrl}/plan-select/${interviewId}?style=${illustrationStyle}`;

      const interview = await prisma.interview.findUnique({
        where: { id: interviewId },
      });

      if (!interview || interview.status !== "completed") {
        return NextResponse.json(
          { success: false, error: "インタビューが完了していません" },
          { status: 400 }
        );
      }

      const existingPayment = await prisma.payment.findFirst({
        where: {
          interviewId,
          status: { in: ["pending", "paid"] },
        },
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

      sessionMetadata = {
        interviewId,
        illustrationStyle,
        plan,
        pageCount: String(pageCount),
      };
      paymentData = {
        interviewId,
        email,
        type: "initial",
        illustrationStyle,
        plan,
        pageCount,
        amountYen: PRICING_PLANS[planKey].priceYen,
        status: "pending",
      };
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: sessionMetadata,
      success_url: successUrl,
      cancel_url: cancelUrl,
    });

    await prisma.payment.create({
      data: {
        ...paymentData,
        stripeSessionId: session.id,
      },
    });

    return NextResponse.json({
      success: true,
      data: { checkoutUrl: session.url },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: getCheckoutErrorMessage(error) },
      { status: 500 }
    );
  }
}
