import { prisma } from "./prisma";
import { getStripe } from "./stripe";

const MAX_CHECKOUTS = 48;
const CONCURRENCY = 6;
const MAX_WALL_MS = 8_000;
const READ_OPTIONS = { timeout: 2_000, maxNetworkRetries: 0 };
const liveCheckoutId = /^cs_live_[A-Za-z0-9]+$/;

type PaymentTotals = {
  currency: "JPY";
  capturedYen: number;
  refundedYen: number;
  netBeforeFeesYen: number;
  capturedCount: number;
};
export type AdminPayments = {
  customers: { available: true; totals: PaymentTotals } |
    { available: false; reason: "limit" | "unavailable" };
  bankPayouts: { available: true; paidYen: number; count: number } |
    { available: false; reason: "app-attribution-unverified" | "limit" | "unavailable" };
};

const bankPayouts = { available: false, reason: "app-attribution-unverified" } as const;
const unavailable = (reason: "limit" | "unavailable"): AdminPayments => ({
  customers: { available: false, reason }, bankPayouts,
});
const isNonnegativeInteger = (n: number) => Number.isSafeInteger(n) && n >= 0;

type CheckoutIdentity = { stripeSessionId: string; stripePaymentIntent: string | null };
type ChargeTotal = { id: string; amount: number; refunded: number };

async function readCharge(stripe: ReturnType<typeof getStripe>, row: CheckoutIdentity, deadline: number): Promise<ChargeTotal | null> {
  if (Date.now() >= deadline) throw new Error("Payment report deadline exceeded");
  const session = await stripe.checkout.sessions.retrieve(
    row.stripeSessionId, { expand: ["payment_intent.latest_charge"] }, READ_OPTIONS,
  );
  if (!session.livemode || session.mode !== "payment" || session.id !== row.stripeSessionId) {
    throw new Error("Unverified checkout");
  }
  if (session.payment_status !== "paid") return null;
  const intent = session.payment_intent;
  if (!intent || typeof intent === "string" || !intent.livemode ||
      intent.status !== "succeeded" || intent.currency !== "jpy" ||
      (row.stripePaymentIntent !== null && row.stripePaymentIntent !== intent.id)) {
    throw new Error("Unverified payment intent");
  }
  const charge = intent.latest_charge;
  if (!charge || typeof charge === "string" || !charge.livemode || !charge.captured ||
      !charge.paid || charge.status !== "succeeded" || charge.currency !== "jpy" ||
      !isNonnegativeInteger(charge.amount_captured) || charge.amount_captured === 0 ||
      charge.amount_captured !== intent.amount_received ||
      !isNonnegativeInteger(charge.amount_refunded) || charge.amount_refunded > charge.amount_captured) {
    throw new Error("Unverified customer charge");
  }
  const amount = charge.amount_captured;

  // A refund request does not mean that the money was returned. Count only
  // succeeded Stripe refund objects and never treat a truncated list as complete.
  let refunded = 0;
  if (charge.amount_refunded > 0) {
    if (Date.now() >= deadline) throw new Error("Payment report deadline exceeded");
    const refunds = await stripe.refunds.list({ charge: charge.id, limit: 100 }, READ_OPTIONS);
    if (refunds.has_more) throw new Error("Refund list is incomplete");
    const seen = new Set<string>();
    for (const refund of refunds.data) {
      if (refund.status !== "succeeded" || seen.has(refund.id)) continue;
      if (refund.currency !== "jpy" || !isNonnegativeInteger(refund.amount)) throw new Error("Unverified refund");
      seen.add(refund.id);
      refunded += refund.amount;
    }
    if (!isNonnegativeInteger(refunded) || refunded > amount || refunded > charge.amount_refunded) {
      throw new Error("Unverified refund total");
    }
  }
  return { id: charge.id, amount, refunded };
}

/** Read only after admin authorization. Scopes Stripe reads to this app's stored checkout IDs. */
async function readCustomerPayments(periodStartAt: string, asOf: string): Promise<AdminPayments> {
  try {
    const start = new Date(periodStartAt);
    const until = new Date(asOf);
    if (!(start.getTime() <= until.getTime())) return unavailable("unavailable");
    const deadline = Date.now() + MAX_WALL_MS;
    const query = {
      where: {
        amountYen: { gt: 0 },
        stripeSessionId: { startsWith: "cs_live_" },
        createdAt: { gte: start, lte: until },
      },
      select: { stripeSessionId: true, stripePaymentIntent: true },
      take: MAX_CHECKOUTS + 1,
    } as const;
    const [payments, packs] = await Promise.all([
      prisma.payment.findMany(query), prisma.shelfPack.findMany(query),
    ]);

    const unique = new Map<string, CheckoutIdentity>();
    for (const row of [...payments, ...packs]) {
      if (!liveCheckoutId.test(row.stripeSessionId)) continue;
      const previous = unique.get(row.stripeSessionId);
      if (previous?.stripePaymentIntent && row.stripePaymentIntent &&
          previous.stripePaymentIntent !== row.stripePaymentIntent) return unavailable("unavailable");
      if (!previous?.stripePaymentIntent) unique.set(row.stripeSessionId, row);
    }
    if (payments.length > MAX_CHECKOUTS || packs.length > MAX_CHECKOUTS || unique.size > MAX_CHECKOUTS) {
      return unavailable("limit");
    }
    // Zero is scoped strictly to locally recorded checkout candidates, not the
    // whole Stripe account, missing/deleted rows or bank movement.
    const totals: PaymentTotals = {
      currency: "JPY", capturedYen: 0, refundedYen: 0, netBeforeFeesYen: 0, capturedCount: 0,
    };
    const checkouts = [...unique.values()];
    if (checkouts.length === 0) return { customers: { available: true, totals }, bankPayouts };
    const stripe = getStripe();
    const charges = new Map<string, ChargeTotal>();
    for (let index = 0; index < checkouts.length; index += CONCURRENCY) {
      const batch = await Promise.all(checkouts.slice(index, index + CONCURRENCY)
        .map(row => readCharge(stripe, row, deadline)));
      for (const charge of batch) {
        if (!charge) continue;
        const previous = charges.get(charge.id);
        if (previous && (previous.amount !== charge.amount || previous.refunded !== charge.refunded)) {
          return unavailable("unavailable");
        }
        charges.set(charge.id, charge);
      }
    }
    if (Date.now() >= deadline) return unavailable("unavailable");
    for (const charge of charges.values()) {
      totals.capturedYen += charge.amount;
      totals.refundedYen += charge.refunded;
    }
    if (!isNonnegativeInteger(totals.capturedYen) || !isNonnegativeInteger(totals.refundedYen)) {
      return unavailable("unavailable");
    }
    totals.netBeforeFeesYen = totals.capturedYen - totals.refundedYen;
    totals.capturedCount = charges.size;
    // Account payouts may include other services and fees; do not query or
    // present account-wide bank payouts as money attributable to this app.
    return { customers: { available: true, totals }, bankPayouts };
  } catch {
    // No Stripe/DB errors, payment IDs or customer information in the view.
    return unavailable("unavailable");
  }
}

/** Only available for an independently confirmed Omoidana-only Stripe account. */
async function readDedicatedPayouts(periodStartAt: string, asOf: string): Promise<AdminPayments["bankPayouts"]> {
  const expected = process.env.OMOIDANA_STRIPE_DEDICATED_ACCOUNT_ID;
  if (process.env.DEPLOYMENT_TIER !== "production" || !expected || !/^acct_[A-Za-z0-9]+$/.test(expected)) {
    return bankPayouts;
  }
  try {
    const start = Math.floor(Date.parse(periodStartAt) / 1000);
    const end = Math.floor(Date.parse(asOf) / 1000);
    if (!(start <= end)) return { available: false, reason: "unavailable" };
    const stripe = getStripe();
    const account = await stripe.accounts.retrieve(null, undefined, READ_OPTIONS);
    if (account.id !== expected) return bankPayouts;
    const response = await stripe.payouts.list({
      arrival_date: { gte: start, lte: end }, status: "paid", limit: 100,
    }, READ_OPTIONS);
    if (response.has_more) return { available: false, reason: "limit" };
    let paidYen = 0;
    const seen = new Set<string>();
    for (const payout of response.data) {
      if (!payout.livemode || payout.status !== "paid" || payout.type !== "bank_account" ||
          payout.currency !== "jpy" || payout.arrival_date < start || payout.arrival_date > end ||
          payout.reversed_by || payout.original_payout || seen.has(payout.id)) continue;
      if (!isNonnegativeInteger(payout.amount)) return { available: false, reason: "unavailable" };
      seen.add(payout.id);
      paidYen += payout.amount;
    }
    return isNonnegativeInteger(paidYen)
      ? { available: true, paidYen, count: seen.size }
      : { available: false, reason: "unavailable" };
  } catch {
    return { available: false, reason: "unavailable" };
  }
}

export async function getAdminPayments(periodStartAt: string, asOf: string): Promise<AdminPayments> {
  const [checkouts, payouts] = await Promise.all([
    readCustomerPayments(periodStartAt, asOf), readDedicatedPayouts(periodStartAt, asOf),
  ]);
  return { customers: checkouts.customers, bankPayouts: payouts };
}
