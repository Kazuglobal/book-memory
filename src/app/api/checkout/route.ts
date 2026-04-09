import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/appConfig";
import { getStripe, getStripePrices } from "@/lib/stripe";
import { PRICING_PLANS } from "@/lib/constants";
import { validateCheckoutRequest, getPageCountForPlan } from "@/lib/checkout";
import type { PricingPlan } from "@/lib/constants";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      interviewId: string;
      illustrationStyle: string;
      plan: string;
      email: string;
    };

    const validation = validateCheckoutRequest(body);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }

    const { interviewId, illustrationStyle, plan, email } = body;

    // Verify interview exists and is completed
    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
    });

    if (!interview || interview.status !== "completed") {
      return NextResponse.json(
        { success: false, error: "インタビューが完了していません" },
        { status: 400 }
      );
    }

    // Prevent duplicate payments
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

    const planKey = plan as PricingPlan;
    const pageCount = getPageCountForPlan(plan)!;
    const priceId = getStripePrices()[planKey];
    const stripe = getStripe();
    const baseUrl = getBaseUrl();

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: {
        interviewId,
        illustrationStyle,
        plan,
        pageCount: String(pageCount),
      },
      success_url: `${baseUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/plan-select/${interviewId}?style=${illustrationStyle}`,
    });

    await prisma.payment.create({
      data: {
        interviewId,
        email,
        illustrationStyle,
        plan,
        pageCount,
        amountYen: PRICING_PLANS[planKey].priceYen,
        stripeSessionId: session.id,
        status: "pending",
      },
    });

    return NextResponse.json({
      success: true,
      data: { checkoutUrl: session.url },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
