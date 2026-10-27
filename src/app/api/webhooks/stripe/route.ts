import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe, getStripeWebhookSecret } from "@/lib/stripe";
import { shouldProcessWebhook, assertPaymentMatchesStripeSession } from "@/lib/checkout";
import { isValidPaymentType } from "@/lib/validation";
import { processPaymentAndGenerateBook } from "@/lib/processPayment";
import {
  processShelfPackCheckoutSession,
  processShelfPackExpiredSession,
} from "@/lib/shelfPack";
import { alertPaymentIntegrityMismatch } from "@/lib/paymentIntegrity";
import { failExpiredCheckoutPayment } from "@/lib/pendingCheckout";
import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from "@/lib/i18n";

// 決済経路の locale 伝播: checkout セッション作成時に埋めた Stripe 署名付き
// metadata.locale から生成言語を復元する。欠落・不正値は DEFAULT_LOCALE（ja）。
// locale は生成テキストの言語選択にのみ使われ、金額・整合性検証には関与しない。
function localeFromSessionMetadata(
  metadata: Record<string, string> | null | undefined
): SupportedLocale {
  const value = metadata?.locale;
  return value != null && isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

// 600s requires the Vercel Pro plan (Hobby caps at 300s). The 30-page custom
// plan needs ~250-300s typical, so 600s leaves retry headroom. Keep this BELOW
// the stale-generation watchdog (12 min) so timed-out runs still auto-refund.
export const maxDuration = 600;

export async function POST(request: Request) {
  // Read raw body FIRST — can only be read once
  const rawBody = await request.text();
  const sig = request.headers.get("stripe-signature");

  if (!sig) {
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 }
    );
  }

  let event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(
      rawBody,
      sig,
      getStripeWebhookSecret()
    );
  } catch (err) {
    console.error("[api.webhooks.stripe.POST] signature verification failed", err);
    return NextResponse.json(
      { error: "Webhook signature verification failed" },
      { status: 400 }
    );
  }

  if (event.type === "checkout.session.expired") {
    const session = event.data.object;
    if (session.metadata?.type === "shelf_pack") {
      await processShelfPackExpiredSession(session);
    } else {
      // UX-01: an abandoned book purchase must stop blocking the next attempt.
      await failExpiredCheckoutPayment(session.id);
    }
    return NextResponse.json({ received: true });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const metadata = session.metadata;

    if (session.payment_status !== "paid") {
      return NextResponse.json({ received: true });
    }

    // 施策5: 幹事まとめ払い（人数パック）のセッションは Payment ではなく
    // ShelfPack を paid にするだけで完了する（絵本生成はシート消費時）。
    if (metadata?.type === "shelf_pack") {
      await processShelfPackCheckoutSession(session);
      return NextResponse.json({ received: true });
    }

    if (
      !metadata?.illustrationStyle ||
      !metadata?.plan ||
      !metadata?.pageCount
    ) {
      return NextResponse.json({ received: true });
    }

    const payment = await prisma.payment.findUnique({
      where: { stripeSessionId: session.id },
    });

    if (!payment) {
      return NextResponse.json({ received: true });
    }

    // Idempotency: skip if already processed
    if (!shouldProcessWebhook(payment.status)) {
      return NextResponse.json({ received: true });
    }

    // Validate payment row matches Stripe session
    const matchResult = assertPaymentMatchesStripeSession(payment, session, metadata);
    if (!matchResult.ok) {
      // Integrity drift (server-side config or bug; metadata is Stripe-signed and cannot be
      // tampered by the client). Mark a terminal status so Stripe retries stop and the success
      // page can surface a support prompt. Refund is intentionally MANUAL — we never auto-move
      // money from a path that triggers on our own integrity bugs.
      const claimed = await prisma.payment.updateMany({
        where: { id: payment.id, status: "pending" },
        data: { status: "paid_integrity_mismatch" },
      });
      if (claimed.count > 0) {
        alertPaymentIntegrityMismatch({
          paymentId: payment.id,
          reason: matchResult.reason,
          source: "webhook",
        });
      }
      return NextResponse.json({ received: true });
    }

    if (!isValidPaymentType(payment.type)) {
      return NextResponse.json(
        { error: "Invalid payment type in DB" },
        { status: 400 }
      );
    }

    const stripePaymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id ?? null;

    const locale = localeFromSessionMetadata(metadata);

    await processPaymentAndGenerateBook({
      paymentId: payment.id,
      stripePaymentIntentId,
      interviewId: payment.interviewId,
      illustrationStyle: payment.illustrationStyle,
      plan: payment.plan,
      pageCount: payment.pageCount,
      type: payment.type,
      sourceBookId: payment.sourceBookId,
      // 非デフォルト locale のときだけ渡す: ja の呼び出しは従来と同一に保つ
      // （processPaymentAndGenerateBook 側の既定値が DEFAULT_LOCALE）。
      ...(locale === DEFAULT_LOCALE ? {} : { locale }),
    });
  }

  return NextResponse.json({ received: true });
}
