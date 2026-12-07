import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentUpdateMany: vi.fn(),
  paymentFindUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      updateMany: mocks.paymentUpdateMany,
      findUnique: mocks.paymentFindUnique,
    },
  },
}));

import {
  failExpiredCheckoutPayment,
  peekCompletedCheckout,
  resolveBlockingPayment,
  type BlockingPayment,
  type RequestedCheckout,
} from "@/lib/pendingCheckout";

const NOW = Date.parse("2026-10-27T12:00:00Z");

const pending: BlockingPayment = {
  id: "pay_1",
  status: "pending",
  bookId: null,
  stripeSessionId: "cs_test_old",
  shelfPackId: null,
  ownerClaimToken: "claim-old",
  email: "reader@example.com",
  type: "initial",
  illustrationStyle: "watercolor",
  plan: "standard",
  pageCount: 6,
  amountYen: 2480,
  sourceBookId: null,
};

const samePurchase: RequestedCheckout = {
  email: "reader@example.com",
  type: "initial",
  illustrationStyle: "watercolor",
  plan: "standard",
  pageCount: 6,
  amountYen: 2480,
  sourceBookId: null,
  locale: "ja",
};

function session(overrides: Record<string, unknown>) {
  return {
    id: "cs_test_old",
    status: "open",
    payment_status: "unpaid",
    url: "https://checkout.stripe.com/c/old",
    amount_total: samePurchase.amountYen,
    currency: "jpy",
    expires_at: Math.floor(NOW / 1000) + 60 * 60,
    ...overrides,
  };
}

function sessions(retrieved: unknown[], expire?: () => Promise<unknown>) {
  const retrieve = vi.fn();
  for (const value of retrieved) {
    if (value instanceof Error) retrieve.mockRejectedValueOnce(value);
    else retrieve.mockResolvedValueOnce(value);
  }
  return {
    retrieve,
    expire: vi.fn(expire ?? (async () => ({ id: "cs_test_old", status: "expired" }))),
  };
}

describe("resolveBlockingPayment", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { amount_total: 980, currency: "jpy" },
    { amount_total: samePurchase.amountYen, currency: "usd" },
    { automatic_tax: { enabled: true }, line_items: { data: [{ price: { tax_behavior: "exclusive" } }] } },
    { automatic_tax: { enabled: true } },
    { adaptive_pricing: { enabled: true } },
  ])("replaces an open Checkout session whose total can differ from the order (%j)", async (override) => {
    const stripe = sessions([session(override)]);
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });

    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });

    expect(result).toEqual({ kind: "proceed" });
    expect(stripe.retrieve).toHaveBeenCalledWith(pending.stripeSessionId, { expand: ["line_items"] });
    expect(stripe.expire).toHaveBeenCalledWith(pending.stripeSessionId);
  });

  it("resumes an automatic-tax session when Stripe confirms inclusive pricing", async () => {
    const stripe = sessions([session({
      automatic_tax: { enabled: true },
      line_items: { data: [{ price: { tax_behavior: "inclusive" } }] },
    })]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });

    expect(result).toMatchObject({ kind: "resume", sessionId: pending.stripeSessionId });
    expect(stripe.expire).not.toHaveBeenCalled();
  });

  it("sends a paid order with a book straight to the book", async () => {
    const stripe = sessions([]);
    const result = await resolveBlockingPayment({
      payment: { ...pending, status: "paid", bookId: "book_1" },
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "bookReady", bookId: "book_1" });
    expect(stripe.retrieve).not.toHaveBeenCalled();
  });

  // A claim links the Book in the same transaction, so a paid row only loses
  // its bookId when the owner deleted the book (Payment.bookId is ON DELETE
  // SET NULL). Sending that buyer to /checkout/success polled for 60 seconds
  // and then failed (adversarial review 2026-10-27).
  it("no longer blocks a new purchase once the paid order's book was deleted", async () => {
    const stripe = sessions([]);
    const result = await resolveBlockingPayment({
      payment: { ...pending, status: "paid" },
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
    expect(stripe.retrieve).not.toHaveBeenCalled();
  });

  it("does not hand out a second prepaid pack seat after the seat's book was deleted", async () => {
    const result = await resolveBlockingPayment({
      payment: { ...pending, status: "paid", shelfPackId: "pack_1", amountYen: 0 },
      requested: null,
      sessions: sessions([]) as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "seatUsed" });
  });

  // Second review (2026-10-27): "busy" here also blocked buying with a card,
  // so the reader could never make the book again.
  it("lets the reader buy with a card after deleting the book their seat paid for", async () => {
    const result = await resolveBlockingPayment({
      payment: { ...pending, status: "paid", shelfPackId: "pack_1", amountYen: 0 },
      requested: samePurchase,
      sessions: sessions([]) as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
  });

  // The generation language travels only in the Stripe session's metadata.
  it("does not resume a session opened in another language: it is replaced", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    const stripe = sessions([session({ metadata: {} })]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: { ...samePurchase, locale: "en" },
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
    expect(stripe.expire).toHaveBeenCalledWith("cs_test_old");
  });

  it("resumes an English session for an English buyer", async () => {
    const stripe = sessions([session({ metadata: { locale: "en" } })]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: { ...samePurchase, locale: "en" },
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toMatchObject({ kind: "resume", sessionId: "cs_test_old" });
    expect(stripe.expire).not.toHaveBeenCalled();
  });

  it("never touches a pack seat's ¥0 payment", async () => {
    const stripe = sessions([]);
    const result = await resolveBlockingPayment({
      payment: { ...pending, shelfPackId: "pack_1", stripeSessionId: "shelfpack_x" },
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "busy" });
    expect(stripe.retrieve).not.toHaveBeenCalled();
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("resumes the same open purchase instead of creating a second session", async () => {
    const stripe = sessions([session({})]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({
      kind: "resume",
      checkoutUrl: "https://checkout.stripe.com/c/old",
      sessionId: "cs_test_old",
      paymentId: "pay_1",
    });
    expect(stripe.expire).not.toHaveBeenCalled();
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("expires the open session and frees the slot when the buyer changed the plan", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    const stripe = sessions([session({})]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: { ...samePurchase, plan: "premium", pageCount: 12, amountYen: 3980 },
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
    expect(stripe.expire).toHaveBeenCalledWith("cs_test_old");
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_1", status: "pending" },
      data: { status: "failed" },
    });
  });

  it("replaces an open session that is about to expire", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    const stripe = sessions([session({ expires_at: Math.floor(NOW / 1000) + 60 })]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
    expect(stripe.expire).toHaveBeenCalledWith("cs_test_old");
  });

  it("never resumes for a pack-seat redemption (requested: null)", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    const stripe = sessions([session({})]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: null,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
    expect(stripe.expire).toHaveBeenCalledWith("cs_test_old");
  });

  it("frees the slot of a session Stripe already expired", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    const stripe = sessions([session({ status: "expired", url: null })]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
    expect(stripe.expire).not.toHaveBeenCalled();
  });

  it("sends a completed and paid session to verification, never to a new checkout", async () => {
    const stripe = sessions([session({ status: "complete", payment_status: "paid", url: null })]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "verify", sessionId: "cs_test_old" });
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("keeps refusing while an asynchronous payment is still unpaid", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const stripe = sessions([session({ status: "complete", payment_status: "unpaid", url: null })]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "busy" });
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("keeps refusing when Stripe cannot be reached", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const stripe = sessions([new Error("network down")]);
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "busy" });
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("verifies instead of replacing when the buyer paid in another tab just before the expire", async () => {
    const stripe = sessions(
      [session({}), session({ status: "complete", payment_status: "paid", url: null })],
      async () => {
        throw new Error("This Checkout Session is complete and can no longer be expired");
      }
    );
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: { ...samePurchase, plan: "light", pageCount: 4, amountYen: 1280 },
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "verify", sessionId: "cs_test_old" });
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("re-reads the row when the conditional update loses a race to the payment completing", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 0 });
    mocks.paymentFindUnique.mockResolvedValue({ status: "paid", bookId: null });
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: sessions([session({ status: "expired", url: null })]) as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "verify", sessionId: "cs_test_old" });
  });

  it("proceeds when the expired-session webhook already failed the row", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 0 });
    mocks.paymentFindUnique.mockResolvedValue({ status: "failed", bookId: null });
    const result = await resolveBlockingPayment({
      payment: pending,
      requested: samePurchase,
      sessions: sessions([session({ status: "expired", url: null })]) as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
  });
});

// Second review (2026-10-27): seat redemption must answer a buyer whose card
// payment already went through before it runs any seat check.
describe("peekCompletedCheckout", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("sends a completed, paid checkout to the success page", async () => {
    const stripe = sessions([session({ status: "complete", payment_status: "paid", url: null })]);
    await expect(peekCompletedCheckout(pending, stripe as never)).resolves.toEqual({
      kind: "verify",
      sessionId: "cs_test_old",
    });
    expect(stripe.expire).not.toHaveBeenCalled();
  });

  it("leaves an open checkout for later and never expires it", async () => {
    const stripe = sessions([session({})]);
    await expect(peekCompletedCheckout(pending, stripe as never)).resolves.toBeNull();
    expect(stripe.expire).not.toHaveBeenCalled();
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  // Third review: refusing here hid the reader's live book behind "busy".
  // The destructive step reads Stripe again, so nothing is risked.
  it("leaves the decision for later when Stripe cannot be read", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const stripe = sessions([new Error("network down")]);
    await expect(peekCompletedCheckout(pending, stripe as never)).resolves.toBeNull();
    expect(stripe.expire).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("failExpiredCheckoutPayment", () => {
  it("fails only a pending, non-pack payment of that session", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    await failExpiredCheckoutPayment("cs_test_old");
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { stripeSessionId: "cs_test_old", status: "pending", shelfPackId: null },
      data: { status: "failed" },
    });
  });
});

// Review 2026-12-02: a free book's Payment has no Stripe session, so nothing
// ever moved a row left `pending` by a crashed start. It blocked the free book,
// the card checkout and the pack seat for that interview forever.
describe("a free mini-book payment left pending by a crashed start", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  const free: BlockingPayment = {
    ...pending,
    plan: "free",
    amountYen: 0,
    stripeSessionId: "free_abc",
    ownerClaimToken: null,
  };

  it.each([
    ["a card checkout", samePurchase],
    ["a seat redemption", null],
  ])("is failed after five minutes so %s can proceed", async (_label, requested) => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    const stripe = sessions([]);
    const result = await resolveBlockingPayment({
      payment: { ...free, createdAt: new Date(NOW - 6 * 60 * 1000) },
      requested,
      sessions: stripe as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "proceed" });
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_1", status: "pending" },
      data: { status: "failed" },
    });
    expect(stripe.retrieve).not.toHaveBeenCalled();
  });

  it("still blocks while the start may be running", async () => {
    const result = await resolveBlockingPayment({
      payment: { ...free, createdAt: new Date(NOW - 60 * 1000) },
      requested: samePurchase,
      sessions: sessions([]) as never,
      now: NOW,
    });
    expect(result).toEqual({ kind: "busy" });
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });
});
