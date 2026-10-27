import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentUpdateMany: vi.fn(),
  shouldProcessWebhook: vi.fn(),
  assertPaymentMatchesStripeSession: vi.fn(),
  isValidPaymentType: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
  processShelfPackCheckoutSession: vi.fn(),
  processShelfPackExpiredSession: vi.fn(),
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    webhooks: {
      constructEvent: mocks.constructEvent,
    },
  }),
  getStripeWebhookSecret: () => "whsec_test",
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findUnique: mocks.paymentFindUnique,
      updateMany: mocks.paymentUpdateMany,
    },
  },
}));

vi.mock("@/lib/checkout", () => ({
  shouldProcessWebhook: mocks.shouldProcessWebhook,
  assertPaymentMatchesStripeSession: mocks.assertPaymentMatchesStripeSession,
}));

vi.mock("@/lib/validation", () => ({
  isValidPaymentType: mocks.isValidPaymentType,
}));

vi.mock("@/lib/processPayment", () => ({
  processPaymentAndGenerateBook: mocks.processPaymentAndGenerateBook,
}));

vi.mock("@/lib/shelfPack", () => ({
  processShelfPackCheckoutSession: mocks.processShelfPackCheckoutSession,
  processShelfPackExpiredSession: mocks.processShelfPackExpiredSession,
}));

function makePayment(overrides: Record<string, unknown> = {}) {
  return {
    id: "pay_test",
    interviewId: "clxinterviewabcdefghij",
    sourceBookId: null,
    status: "pending",
    plan: "standard",
    pageCount: 6,
    amountYen: 500,
    illustrationStyle: "watercolor",
    type: "initial",
    ...overrides,
  };
}

function makeSession(overrides: Record<string, unknown> = {}) {
  return {
    id: "cs_test",
    metadata: {
      illustrationStyle: "watercolor",
      plan: "standard",
      pageCount: "6",
      type: "initial",
    },
    payment_intent: "pi_test",
    amount_total: 500,
    payment_status: "paid",
    ...overrides,
  };
}

describe("stripe webhook route", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("marks a shelf-pack checkout terminal when Stripe reports it expired", async () => {
    const session = makeSession({
      id: "cs_shelf_pack_expired",
      payment_status: "unpaid",
      status: "expired",
      metadata: { type: "shelf_pack", shelfId: "shelf_1" },
    });
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.expired",
      data: { object: session },
    });

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processShelfPackExpiredSession).toHaveBeenCalledWith(session);
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("frees an abandoned book purchase when Stripe expires its session (UX-01)", async () => {
    const session = makeSession({
      id: "cs_book_expired",
      payment_status: "unpaid",
      status: "expired",
    });
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.expired",
      data: { object: session },
    });
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    // Only a still-pending, non-pack row moves: a paid row is never touched.
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { stripeSessionId: "cs_book_expired", status: "pending", shelfPackId: null },
      data: { status: "failed" },
    });
    expect(mocks.processShelfPackExpiredSession).not.toHaveBeenCalled();
  });

  it("processes initial payment when all checks pass", async () => {
    const payment = makePayment();
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: { object: makeSession() },
    });
    mocks.paymentFindUnique.mockResolvedValue(payment);
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(true);

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith({
      paymentId: "pay_test",
      stripePaymentIntentId: "pi_test",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "watercolor",
      plan: "standard",
      pageCount: 6,
      type: "initial",
      sourceBookId: null,
    });
  });

  it("accepts regenerate payment and forwards payment.* data", async () => {
    const payment = makePayment({
      id: "pay_regen",
      plan: "premium",
      pageCount: 12,
      amountYen: 3980,
      illustrationStyle: "storybook",
      type: "regenerate",
      sourceBookId: "source_book",
    });
    const session = makeSession({
      id: "cs_regen",
      metadata: {
        illustrationStyle: "storybook",
        plan: "premium",
        pageCount: "12",
        type: "regenerate",
        bookId: "source_book",
      },
      payment_intent: "pi_regen",
      amount_total: 3980,
    });
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: { object: session },
    });
    mocks.paymentFindUnique.mockResolvedValue(payment);
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(true);

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith({
      paymentId: "pay_regen",
      stripePaymentIntentId: "pi_regen",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "storybook",
      plan: "premium",
      pageCount: 12,
      type: "regenerate",
      sourceBookId: "source_book",
    });
  });

  it("returns 200 and does not process when assertPaymentMatchesStripeSession fails (amount mismatch)", async () => {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: { object: makeSession() },
    });
    mocks.paymentFindUnique.mockResolvedValue(makePayment());
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({
      ok: false,
      reason: "amount",
    });
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("marks the payment paid_integrity_mismatch (pending only) and does not process on mismatch", async () => {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: { object: makeSession() },
    });
    mocks.paymentFindUnique.mockResolvedValue(makePayment());
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({
      ok: false,
      reason: "amount",
    });
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_test", status: "pending" },
      data: { status: "paid_integrity_mismatch" },
    });
  });

  it("returns 200 and does not process when checkout session is not paid", async () => {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: {
        object: makeSession({
          payment_status: "unpaid",
        }),
      },
    });

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.paymentFindUnique).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("returns 200 when metadata.type does not match payment.type", async () => {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: { object: makeSession() },
    });
    mocks.paymentFindUnique.mockResolvedValue(makePayment({ type: "regenerate" }));
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({
      ok: false,
      reason: "type",
    });

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("returns 200 when sourceBookId mismatch for regenerate", async () => {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: {
        object: makeSession({
          metadata: {
            illustrationStyle: "watercolor",
            plan: "standard",
            pageCount: "6",
            type: "regenerate",
            bookId: "wrong_book",
          },
        }),
      },
    });
    mocks.paymentFindUnique.mockResolvedValue(
      makePayment({ type: "regenerate", sourceBookId: "correct_book" })
    );
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({
      ok: false,
      reason: "sourceBook",
    });

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("ignores sessions without required metadata fields", async () => {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_incomplete",
          metadata: { type: "initial" },
          payment_intent: "pi_test",
        },
      },
    });

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.paymentFindUnique).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("processes custom plan payment with pageCount from payment row", async () => {
    const payment = makePayment({
      plan: "custom",
      pageCount: 15,
      amountYen: 1500,
    });
    const session = makeSession({
      metadata: {
        illustrationStyle: "watercolor",
        plan: "custom",
        pageCount: "15",
        type: "initial",
      },
      amount_total: 1500,
    });
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: { object: session },
    });
    mocks.paymentFindUnique.mockResolvedValue(payment);
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(true);

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({
        plan: "custom",
        pageCount: 15,
        illustrationStyle: "watercolor",
      })
    );
  });
});
