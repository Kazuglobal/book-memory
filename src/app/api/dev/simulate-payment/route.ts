import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";
import { createBookOwnerCookie } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";

/**
 * DEV ONLY — simulates the Stripe webhook for local E2E verification when
 * `stripe listen` is not running. Finds the pending payment for an interview
 * and runs the exact same processing path the webhook uses.
 *
 * Returns 404 outside development so it can never run in production.
 */
export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
    return NextResponse.json({ success: false }, { status: 404 });
  }

  const { interviewId } = (await request.json().catch(() => ({}))) as {
    interviewId?: string;
  };

  if (!interviewId || !isValidId(interviewId)) {
    return NextResponse.json(
      { success: false, error: "invalid interviewId" },
      { status: 400 }
    );
  }

  const payment = await prisma.payment.findFirst({
    where: { interviewId, status: "pending" },
    orderBy: { createdAt: "desc" },
  });

  if (!payment) {
    return NextResponse.json(
      { success: false, error: "no pending payment for interview" },
      { status: 404 }
    );
  }

  const bookId = await processPaymentAndGenerateBook({
    paymentId: payment.id,
    stripePaymentIntentId: `pi_dev_${Date.now()}`,
    interviewId: payment.interviewId,
    illustrationStyle: payment.illustrationStyle,
    plan: payment.plan,
    pageCount: payment.pageCount,
    type: payment.type === "regenerate" ? "regenerate" : "initial",
    sourceBookId: payment.sourceBookId,
  });

  return NextResponse.json({ success: true, data: { bookId, paymentId: payment.id } });
}

/**
 * DEV ONLY — claims owner access to a book in this browser, mirroring what
 * /checkout/success does after a real payment. GET /api/dev/simulate-payment?claim=<bookId>
 */
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
    return NextResponse.json({ success: false }, { status: 404 });
  }

  const bookId = request.nextUrl.searchParams.get("claim");
  if (!bookId || !isValidId(bookId)) {
    return NextResponse.json({ success: false, error: "invalid bookId" }, { status: 400 });
  }

  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: { id: true, ownerTokenSalt: true },
  });

  if (!book?.ownerTokenSalt) {
    return NextResponse.json({ success: false, error: "book not found" }, { status: 404 });
  }

  const cookie = createBookOwnerCookie(book.id, book.ownerTokenSalt);
  const response = NextResponse.redirect(new URL(`/generate/${book.id}`, request.url));
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
