import { prisma } from "./prisma";
import { apiErrorText } from "./apiErrors";
import { PRICING_PLANS, SHELF_PACK_CONFIG } from "./constants";
import { DEFAULT_LOCALE, type SupportedLocale } from "./i18n";
import { isValidPricingPlan } from "./validation";
import { MAX_EMAIL_LENGTH } from "./apiSecurity";
import type { PricingPlan } from "./constants";
import type { Prisma, PrismaClient } from "@/generated/prisma";
import type Stripe from "stripe";
import { isD1Runtime } from "./d1Atomic";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// 楽観ロックの再試行回数。同時に叩かれても updateMany の
// seatsUsed 条件が外れた側は次の候補パックへ進む。
const SEAT_CLAIM_MAX_ATTEMPTS = 3;
const RAPID_SEAT_WINDOW_SECONDS = 60;
const RAPID_SEAT_ALERT_THRESHOLD = 3;

/**
 * Emits a stable, no-PII event for Cloudflare Workers Logs alerting. The
 * accountless product cannot prove that multiple claims are the same human, so
 * this is deliberately an operational signal rather than an authorization
 * decision. Alert failures must never consume or deny an otherwise valid seat.
 */
export async function alertOnRapidShelfPackConsumption(
  shelfPackId: string,
  now = new Date()
): Promise<void> {
  const since = new Date(now.getTime() - RAPID_SEAT_WINDOW_SECONDS * 1000);
  const claims = await prisma.payment.count({
    where: {
      shelfPackId,
      createdAt: { gte: since },
      status: { in: ["pending", "paid"] },
    },
  });
  if (claims < RAPID_SEAT_ALERT_THRESHOLD) return;

  console.error(
    `[ALERT][shelf_pack_rapid_consumption] packId=${shelfPackId} claims=${claims} ` +
      `windowSeconds=${RAPID_SEAT_WINDOW_SECONDS} action=support_review`
  );
}

export interface ShelfPackPurchaseRequest {
  plan?: unknown;
  seats?: unknown;
  email?: unknown;
}

export function validateShelfPackPurchase(
  params: ShelfPackPurchaseRequest,
  locale: SupportedLocale = DEFAULT_LOCALE
): { valid: false; error: string } | {
  valid: true;
  plan: PricingPlan;
  seats: number;
  email: string;
} {
  const plan = typeof params.plan === "string" ? params.plan : "";
  if (!isValidPricingPlan(plan)) {
    return { valid: false, error: apiErrorText(locale, "checkout.invalidPlan") };
  }

  const seats = params.seats;
  if (
    typeof seats !== "number" ||
    !Number.isInteger(seats) ||
    seats < SHELF_PACK_CONFIG.minSeats ||
    seats > SHELF_PACK_CONFIG.maxSeats
  ) {
    return {
      valid: false,
      error: apiErrorText(locale, "shelfPack.seatsRange", {
        min: SHELF_PACK_CONFIG.minSeats,
        max: SHELF_PACK_CONFIG.maxSeats,
      }),
    };
  }

  const email = typeof params.email === "string" ? params.email.trim().toLowerCase() : "";
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return { valid: false, error: apiErrorText(locale, "checkout.invalidEmail") };
  }

  return { valid: true, plan: plan as PricingPlan, seats, email };
}

export function calculateShelfPackAmountYen(
  plan: PricingPlan,
  seats: number
): number {
  return PRICING_PLANS[plan].priceYen * seats;
}

export interface ClaimedShelfPackSeat {
  packId: string;
  plan: PricingPlan;
  pageCount: number;
  email: string;
}

export interface ClaimedShelfPackPayment {
  seat: ClaimedShelfPackSeat;
  paymentId: string;
}

function isShelfPackUnavailableError(error: unknown): boolean {
  return error instanceof Error && error.message.includes("SHELF_PACK_UNAVAILABLE");
}

/**
 * D1 path: the Payment_claim_shelf_pack_seat trigger increments the seat in the
 * same SQLite statement that inserts the Payment. A full pack aborts the whole
 * statement; the caller then retries against the next fresh candidate list.
 */
export async function claimShelfPackSeatAndCreatePayment(input: {
  shelfId: string;
  interviewId: string;
  illustrationStyle: string;
  stripeSessionId: string;
}): Promise<ClaimedShelfPackPayment | null> {
  if (!isD1Runtime()) {
    throw new Error("D1 shelf-pack claim called outside Cloudflare");
  }

  for (let attempt = 0; attempt < SEAT_CLAIM_MAX_ATTEMPTS; attempt += 1) {
    const candidates = await prisma.shelfPack.findMany({
      where: { shelfId: input.shelfId, status: "paid" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        plan: true,
        seatsTotal: true,
        seatsUsed: true,
        email: true,
      },
    });
    const candidate = candidates.find(
      (pack) => pack.seatsUsed < pack.seatsTotal && isValidPricingPlan(pack.plan)
    );
    if (!candidate || !isValidPricingPlan(candidate.plan)) {
      return null;
    }

    const seat: ClaimedShelfPackSeat = {
      packId: candidate.id,
      plan: candidate.plan,
      pageCount: PRICING_PLANS[candidate.plan].pages,
      email: candidate.email,
    };

    try {
      const payment = await prisma.payment.create({
        data: {
          interviewId: input.interviewId,
          email: seat.email,
          type: "initial",
          illustrationStyle: input.illustrationStyle,
          plan: seat.plan,
          pageCount: seat.pageCount,
          amountYen: 0,
          stripeSessionId: input.stripeSessionId,
          status: "pending",
          shelfPackId: seat.packId,
        },
        select: { id: true },
      });
      return { seat, paymentId: payment.id };
    } catch (error) {
      if (isShelfPackUnavailableError(error)) {
        continue;
      }
      throw error;
    }
  }

  return null;
}

// 支払い済みパックから1シートを原子的に消費する。
// Prisma はカラム同士の比較（seatsUsed < seatsTotal）を where に書けないため、
// 候補を読み、読んだ時点の seatsUsed を条件に updateMany で楽観的に claim する。
export async function claimShelfPackSeat(
  shelfId: string,
  db: PrismaClient | Prisma.TransactionClient = prisma
): Promise<ClaimedShelfPackSeat | null> {
  for (let attempt = 0; attempt < SEAT_CLAIM_MAX_ATTEMPTS; attempt += 1) {
    const packs = await db.shelfPack.findMany({
      where: { shelfId, status: "paid" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        plan: true,
        seatsTotal: true,
        seatsUsed: true,
        email: true,
      },
    });

    const candidate = packs.find((pack) => pack.seatsUsed < pack.seatsTotal);
    if (!candidate) {
      return null;
    }

    const claimed = await db.shelfPack.updateMany({
      where: {
        id: candidate.id,
        status: "paid",
        seatsUsed: candidate.seatsUsed,
      },
      data: { seatsUsed: { increment: 1 } },
    });

    if (claimed.count === 1 && isValidPricingPlan(candidate.plan)) {
      return {
        packId: candidate.id,
        plan: candidate.plan as PricingPlan,
        pageCount: PRICING_PLANS[candidate.plan as PricingPlan].pages,
        email: candidate.email,
      };
    }
  }

  return null;
}

// 生成失敗時などにシートをパックへ戻す。
// 呼び出し元が Payment のステータス更新と同一トランザクションで原子的に
// 実行できるよう、トランザクションクライアントを受け取れる(監査P-3)。
export async function returnShelfPackSeat(
  packId: string,
  db: PrismaClient | Prisma.TransactionClient = prisma
): Promise<void> {
  await db.shelfPack.updateMany({
    where: { id: packId, seatsUsed: { gt: 0 } },
    data: { seatsUsed: { decrement: 1 } },
  });
}

export interface ShelfPackSeatAvailability {
  plan: PricingPlan;
  seatsLeft: number;
}

// plan-select で参加者に「幹事支払い済み」導線を出すための空き照会。
export async function getAvailableShelfPackSeat(
  shelfId: string
): Promise<ShelfPackSeatAvailability | null> {
  const packs = await prisma.shelfPack.findMany({
    where: { shelfId, status: "paid" },
    orderBy: { createdAt: "asc" },
    select: { plan: true, seatsTotal: true, seatsUsed: true },
  });

  const available = packs.find(
    (pack) => pack.seatsUsed < pack.seatsTotal && isValidPricingPlan(pack.plan)
  );

  if (!available) {
    return null;
  }

  return {
    plan: available.plan as PricingPlan,
    seatsLeft: available.seatsTotal - available.seatsUsed,
  };
}

// Stripe webhook から呼ばれる。metadata.type === "shelf_pack" のセッションを
// 冪等に処理する（pending の行だけが paid になる）。整合しない場合は failed。
export async function processShelfPackCheckoutSession(
  session: Stripe.Checkout.Session
): Promise<void> {
  const metadata = session.metadata ?? {};

  const pack = await prisma.shelfPack.findUnique({
    where: { stripeSessionId: session.id },
  });

  if (!pack) {
    // The pack row is gone — most likely its shelf was deleted while this
    // completion webhook was still in flight. The caller only invokes us for
    // paid sessions, so a paid session with no pack means the customer was
    // charged with no entitlement row. Surface it for a manual refund instead
    // of dropping it silently.
    if (session.payment_status === "paid") {
      console.error(
        `[ALERT][shelf_pack_orphaned_charge] No ShelfPack row for paid Stripe ` +
          `session ${session.id}; its shelf was likely deleted mid-checkout. ` +
          `Manual refund required.`
      );
    }
    return;
  }

  if (pack.status !== "pending") {
    return;
  }

  const metaSeats =
    metadata.seats != null ? parseInt(metadata.seats, 10) : null;
  const matches =
    metadata.shelfId === pack.shelfId &&
    metadata.plan === pack.plan &&
    metaSeats === pack.seatsTotal &&
    session.amount_total === pack.amountYen;

  if (!matches) {
    const claimed = await prisma.shelfPack.updateMany({
      where: { id: pack.id, status: "pending" },
      data: { status: "failed" },
    });
    if (claimed.count > 0) {
      console.error(
        `[ALERT][shelf_pack_integrity_mismatch] ShelfPack ${pack.id} did not match its ` +
          `Stripe session; marked failed. Manual review + refund required.`
      );
    }
    return;
  }

  const stripePaymentIntent =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? null;

  await prisma.shelfPack.updateMany({
    where: { id: pack.id, status: "pending" },
    data: { status: "paid", stripePaymentIntent },
  });
}

// Expiration is Stripe's authoritative terminal signal for an abandoned
// Checkout Session. Marking it failed makes the row safe to clean up later.
export async function processShelfPackExpiredSession(
  session: Stripe.Checkout.Session
): Promise<void> {
  await prisma.shelfPack.updateMany({
    where: { stripeSessionId: session.id, status: "pending" },
    data: { status: "failed" },
  });
}
