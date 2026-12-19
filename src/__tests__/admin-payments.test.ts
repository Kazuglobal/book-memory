import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const payment = vi.fn();
  const shelfPack = vi.fn();
  const retrieve = vi.fn();
  const refunds = vi.fn();
  const account = vi.fn();
  const payouts = vi.fn();
  return { payment, shelfPack, retrieve, refunds, account, payouts,
    getStripe: vi.fn(() => ({
      checkout: { sessions: { retrieve } }, refunds: { list: refunds },
      accounts: { retrieve: account }, payouts: { list: payouts },
    })) };
});
vi.mock("../lib/prisma", () => ({ prisma: {
  payment: { findMany: mocks.payment }, shelfPack: { findMany: mocks.shelfPack },
} }));
vi.mock("../lib/stripe", () => ({ getStripe: mocks.getStripe }));

import { getAdminPayments } from "../lib/adminPayments";

const start = "2026-12-09T15:00:00.000Z";
const end = "2026-12-16T10:00:00.000Z";
const instant = Math.floor(Date.parse(end) / 1000) - 60;
const row = { stripeSessionId: "cs_live_matching", stripePaymentIntent: "pi_matching" };
const stubRow = (stripeSessionId: string) => ({ stripeSessionId, stripePaymentIntent: null });

function captured(
  id = "cs_live_matching",
  amount = 4800,
  refunded = 0,
  intent = "pi_matching",
) {
  return {
    id, livemode: true, mode: "payment", payment_status: "paid",
    payment_intent: {
      id: intent, livemode: true, status: "succeeded", currency: "jpy", amount_received: amount,
      latest_charge: {
        id: `ch_${intent}`, livemode: true, status: "succeeded", currency: "jpy",
        captured: true, paid: true, amount_captured: amount, amount_refunded: refunded,
      },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.payment.mockReset().mockResolvedValue([]);
  mocks.shelfPack.mockReset().mockResolvedValue([]);
  mocks.retrieve.mockReset();
  mocks.refunds.mockReset();
  mocks.account.mockReset();
  mocks.payouts.mockReset();
  vi.stubEnv("DEPLOYMENT_TIER", "production");
  vi.stubEnv("OMOIDANA_STRIPE_DEDICATED_ACCOUNT_ID", "");
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("admin payment summaries", () => {
  it("queries only this app’s checkout and pack IDs; dedupes and counts successful partial refunds", async () => {
    mocks.payment.mockResolvedValue([row, stubRow("cs_test_other"), stubRow("cs_live_unpaid")]);
    mocks.shelfPack.mockResolvedValue([row, stubRow("cs_live_pack")]);
    mocks.retrieve.mockImplementation(async (id) => {
      if (id === "cs_live_matching") return captured(id, 4800, 1500);
      if (id === "cs_live_pack") return captured(id, 2500, 0, "pi_pack");
      return { id, livemode: true, mode: "payment", payment_status: "unpaid" };
    });
    mocks.refunds.mockResolvedValue({ has_more: false, data: [
      { id: "re_good", status: "succeeded", currency: "jpy", amount: 1000 },
      { id: "re_pending", status: "pending", currency: "jpy", amount: 500 },
    ] });
    const result = await getAdminPayments(start, end);
    expect(result).toEqual({
      customers: { available: true, totals: {
        currency: "JPY", capturedYen: 7300, refundedYen: 1000, netBeforeFeesYen: 6300, capturedCount: 2,
      } },
      bankPayouts: { available: false, reason: "app-attribution-unverified" },
    });
    expect(mocks.retrieve.mock.calls.map(args => args[0]).sort()).toEqual(["cs_live_matching", "cs_live_pack", "cs_live_unpaid"]);
    expect(mocks.refunds).toHaveBeenCalledWith({ charge: "ch_pi_matching", limit: 100 }, expect.any(Object));
    expect(mocks.payment).toHaveBeenCalledWith(expect.objectContaining({
      where: { amountYen: { gt: 0 }, stripeSessionId: { startsWith: "cs_live_" },
        createdAt: { gte: new Date(start), lte: new Date(end) } },
      select: { stripeSessionId: true, stripePaymentIntent: true },
    }));
    expect(mocks.account).not.toHaveBeenCalled();
    expect(mocks.payouts).not.toHaveBeenCalled();
  });

  it("does not call Stripe for empty scoped rows and gives an explicitly scoped zero", async () => {
    const result = await getAdminPayments(start, end);
    expect(result.customers).toMatchObject({ available: true, totals: { capturedCount: 0, capturedYen: 0 } });
    expect(mocks.getStripe).not.toHaveBeenCalled();
  });

  it("never represents truncated or permission-denied customer data as a complete amount", async () => {
    mocks.payment.mockResolvedValue(Array.from({ length: 49 }, (_, i) => stubRow(`cs_live_record${i}`)));
    expect((await getAdminPayments(start, end)).customers).toEqual({ available: false, reason: "limit" });
    expect(mocks.getStripe).not.toHaveBeenCalled();
    mocks.payment.mockResolvedValue([row]);
    mocks.retrieve.mockRejectedValue(new Error("private account info"));
    expect((await getAdminPayments(start, end)).customers).toEqual({ available: false, reason: "unavailable" });
  });

  it("does not count a paid status from a different payment intent or a truncated refund list", async () => {
    mocks.payment.mockResolvedValue([row]);
    mocks.retrieve.mockResolvedValue(captured(row.stripeSessionId, 4800, 0, "pi_unrelated"));
    expect((await getAdminPayments(start, end)).customers).toEqual({ available: false, reason: "unavailable" });
    mocks.retrieve.mockResolvedValue(captured(row.stripeSessionId, 4800, 500));
    mocks.refunds.mockResolvedValue({ has_more: true, data: [] });
    expect((await getAdminPayments(start, end)).customers).toEqual({ available: false, reason: "unavailable" });
  });

  it("does not enumerate payouts for an account that does not exactly match the dedicated opt-in", async () => {
    vi.stubEnv("OMOIDANA_STRIPE_DEDICATED_ACCOUNT_ID", "acct_expected");
    mocks.account.mockResolvedValue({ id: "acct_other" });
    const result = await getAdminPayments(start, end);
    expect(result.bankPayouts).toEqual({ available: false, reason: "app-attribution-unverified" });
    expect(mocks.payouts).not.toHaveBeenCalled();
    vi.stubEnv("DEPLOYMENT_TIER", "staging");
    expect((await getAdminPayments(start, end)).bankPayouts.available).toBe(false);
    expect(mocks.account).toHaveBeenCalledTimes(1);
  });

  it("only sums paid live JPY bank transfers in the arrival window on the dedicated account", async () => {
    vi.stubEnv("OMOIDANA_STRIPE_DEDICATED_ACCOUNT_ID", "acct_expected");
    mocks.account.mockResolvedValue({ id: "acct_expected" });
    const payout = { id: "po_ok", livemode: true, status: "paid", currency: "jpy", type: "bank_account",
      arrival_date: instant, amount: 6200, reversed_by: null };
    mocks.payouts.mockResolvedValue({ has_more: false, data: [payout, payout,
      { ...payout, id: "po_pending", status: "pending" },
      { ...payout, id: "po_usd", currency: "usd" },
      { ...payout, id: "po_future", arrival_date: Math.floor(Date.parse(end) / 1000) + 60 },
      { ...payout, id: "po_test", livemode: false },
      { ...payout, id: "po_card", type: "card" },
      { ...payout, id: "po_reversed", reversed_by: "po_reversal" },
    ] });
    expect((await getAdminPayments(start, end)).bankPayouts).toEqual({ available: true, paidYen: 6200, count: 1 });
    expect(mocks.payouts).toHaveBeenCalledWith({ arrival_date: {
      gte: Math.floor(Date.parse(start) / 1000), lte: Math.floor(Date.parse(end) / 1000),
    }, status: "paid", limit: 100 }, expect.any(Object));
    mocks.payouts.mockResolvedValue({ has_more: true, data: [] });
    expect((await getAdminPayments(start, end)).bankPayouts).toEqual({ available: false, reason: "limit" });
  });
});
