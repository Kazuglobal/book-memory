import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";
import { createBookOwnerCookie } from "@/lib/bookOwnership";
import { createInterviewOwnerCookie } from "@/lib/interviewOwnership";
import { createShelfOwnerCookie } from "@/lib/shelfOwnership";
import { isValidId } from "@/lib/validation";
import {
  assertSameOriginRequest,
  internalServerError,
  sameOriginError,
} from "@/lib/apiSecurity";

function isLocalDevelopmentRequest(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== "development") {
    return false;
  }

  const hostname = request.nextUrl.hostname;
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

/**
 * DEV ONLY — simulates the Stripe webhook for local E2E verification when
 * `stripe listen` is not running. Finds the pending payment for an interview
 * and runs the exact same processing path the webhook uses.
 *
 * Returns 404 outside loopback development so it can never run in production,
 * preview, or shared staging environments.
 */
export async function POST(request: NextRequest) {
  if (!isLocalDevelopmentRequest(request)) {
    return NextResponse.json({ success: false }, { status: 404 });
  }

  const sameOrigin = assertSameOriginRequest(request);
  if (!sameOrigin.ok) return sameOriginError();

  try {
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
  } catch (error) {
    return internalServerError(error, "api.dev.simulatePayment.POST");
  }
}

/**
 * DEV ONLY — claims owner access to an interview in this browser, mirroring
 * the cookie POST /api/interviews issues. Lets local E2E enter the pre-checkout
 * funnel for a seeded interview without calling Gemini for a first question.
 */
async function claimInterview(request: NextRequest, interviewId: string) {
  if (!isValidId(interviewId)) {
    return NextResponse.json({ success: false, error: "invalid interviewId" }, { status: 400 });
  }

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: { id: true, ownerTokenSalt: true },
  });

  if (!interview?.ownerTokenSalt) {
    return NextResponse.json({ success: false, error: "interview not found" }, { status: 404 });
  }

  const cookie = createInterviewOwnerCookie(interview.id, interview.ownerTokenSalt);
  const response = NextResponse.redirect(
    new URL(`/style-select/${interview.id}`, request.url)
  );
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}

/**
 * DEV ONLY — claims organizer access to a shelf in this browser, mirroring the
 * cookie POST /api/shelves issues. Lets local E2E manage a seeded shelf without
 * spending the per-IP shelf-creation budget (3 per 10 minutes).
 */
async function claimShelf(request: NextRequest, shelfId: string) {
  if (!isValidId(shelfId)) {
    return NextResponse.json({ success: false, error: "invalid shelfId" }, { status: 400 });
  }

  const shelf = await prisma.shelf.findUnique({
    where: { id: shelfId },
    select: { id: true, shareUuid: true, ownerTokenSalt: true },
  });

  if (!shelf) {
    return NextResponse.json({ success: false, error: "shelf not found" }, { status: 404 });
  }

  const cookie = createShelfOwnerCookie(shelf.id, shelf.ownerTokenSalt);
  const response = NextResponse.redirect(new URL(`/shelf/${shelf.shareUuid}`, request.url));
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}

/**
 * DEV ONLY — claims owner access to a book in this browser, mirroring what
 * /checkout/success does after a real payment. GET /api/dev/simulate-payment?claim=<bookId>
 * With ?interview=<interviewId> or ?shelf=<shelfId> it claims that instead.
 */
export async function GET(request: NextRequest) {
  if (!isLocalDevelopmentRequest(request)) {
    return NextResponse.json({ success: false }, { status: 404 });
  }

  try {
    const interviewId = request.nextUrl.searchParams.get("interview");
    if (interviewId !== null) {
      return await claimInterview(request, interviewId);
    }
    const shelfId = request.nextUrl.searchParams.get("shelf");
    if (shelfId !== null) {
      return await claimShelf(request, shelfId);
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
  } catch (error) {
    return internalServerError(error, "api.dev.simulatePayment.GET");
  }
}
