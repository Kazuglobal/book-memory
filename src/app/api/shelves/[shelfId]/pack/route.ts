import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { getBaseUrl, getStripeTaxMode } from "@/lib/appConfig";
import { checkoutTotalMatches, checkoutUsesInclusivePrice, expireOrphanedCheckout } from "@/lib/checkout";
import { getStripe, getStripePrices } from "@/lib/stripe";
import { assertCanManageShelf } from "@/lib/shelfOwnership";
import {
  calculateShelfPackAmountYen,
  validateShelfPackPurchase,
} from "@/lib/shelfPack";
import { isValidId } from "@/lib/validation";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { checkCheckoutRateLimit, getClientKey } from "@/lib/rateLimit";

// 施策5: 幹事まとめ払い（人数パック）の購入開始。
// シェルフの所有者（幹事）だけが、参加者 N 人分のプランを前払い購入できる。
export async function POST(
  request: Request,
  { params }: { params: Promise<{ shelfId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { shelfId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const rateLimit = await checkCheckoutRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "checkout.tooManyAttempts") },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    if (!isValidId(shelfId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    const shelf = await prisma.shelf.findUnique({
      where: { id: shelfId },
      select: { id: true, shareUuid: true, ownerTokenSalt: true },
    });

    if (!shelf || !assertCanManageShelf(request, shelfId, shelf.ownerTokenSalt)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    const body = await readJsonObject(request);
    const validation = validateShelfPackPurchase(body, locale);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }

    const { plan, seats, email } = validation;
    const amountYen = calculateShelfPackAmountYen(plan, seats);

    const stripe = getStripe();
    const baseUrl = getBaseUrl(request.url);
    const shelfUrl = `${baseUrl}/shelf/${shelf.shareUuid}`;
    const taxModeAutomatic = getStripeTaxMode() === "automatic";

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      currency: "jpy",
      adaptive_pricing: { enabled: false },
      customer_email: email,
      line_items: [{ price: getStripePrices()[plan], quantity: seats }],
      metadata: {
        type: "shelf_pack",
        shelfId,
        plan,
        seats: String(seats),
      },
      success_url: `${shelfUrl}?pack=success`,
      cancel_url: `${shelfUrl}?pack=cancel`,
      ...(taxModeAutomatic ? { automatic_tax: { enabled: true }, expand: ["line_items"] } : {}),
    });

    if (
      !session.url ||
      !checkoutTotalMatches(session, amountYen) ||
      (taxModeAutomatic && !checkoutUsesInclusivePrice(session))
    ) {
      console.error("[ALERT][checkout_price_mismatch]", { sessionId: session.id, plan });
      await expireOrphanedCheckout(stripe.checkout.sessions, session.id);
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "checkout.startFailed") },
        { status: 503 }
      );
    }

    await prisma.shelfPack.create({
      data: {
        shelfId,
        plan,
        seatsTotal: seats,
        amountYen,
        email,
        stripeSessionId: session.id,
        status: "pending",
      },
    });

    return NextResponse.json({
      success: true,
      data: { checkoutUrl: session.url },
    });
  } catch (error) {
    return internalServerError(error, "api.shelves.pack.POST", locale);
  }
}
