import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindUnique: vi.fn(),
  paymentUpdate: vi.fn(),
  bookFindUnique: vi.fn(),
  stripeSessionsRetrieve: vi.fn(),
  assertPaymentMatchesStripeSession: vi.fn(),
  isValidPaymentType: vi.fn(),
  shouldProcessWebhook: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
  readCheckoutClaimCookie: vi.fn(),
  createBookOwnerCookie: vi.fn(),
  clearCheckoutClaimCookie: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findUnique: mocks.paymentFindUnique,
      update: mocks.paymentUpdate,
    },
    book: {
      findUnique: mocks.bookFindUnique,
    },
  },
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        retrieve: mocks.stripeSessionsRetrieve,
      },
    },
  }),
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

vi.mock("@/lib/bookOwnership", () => ({
  readCheckoutClaimCookie: mocks.readCheckoutClaimCookie,
  createBookOwnerCookie: mocks.createBookOwnerCookie,
  clearCheckoutClaimCookie: mocks.clearCheckoutClaimCookie,
}));

const BASE_PAYMENT = {
  id: "pay_1",
  interviewId: "clxinterviewabcdefghij",
  illustrationStyle: "storybook",
  plan: "premium",
  pageCount: 10,
  amountYen: 980,
  type: "initial",
  sourceBookId: null,
  status: "pending",
  bookId: null,
  ownerClaimToken: null,
};

describe("checkout verify route: integrity check in fallback path", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns status:error and does NOT call processPayment when mismatch", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...BASE_PAYMENT });
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 9999, // mismatch
      metadata: { plan: "premium", pageCount: "10", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_test",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: false, reason: "amount" });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { status: "error" } });
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    // payment.status must NOT be updated (stay pending for Webhook retry)
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("returns status:error when payment.type is invalid", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...BASE_PAYMENT, type: "unknown" });
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 980,
      metadata: { plan: "premium", pageCount: "10", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_test",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(false);

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { status: "error" } });
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("calls processPayment when all fields match for custom plan", async () => {
    const customPayment = {
      ...BASE_PAYMENT,
      plan: "custom",
      pageCount: 15,
      amountYen: 300 + 80 * 15,
      type: "initial",
    };
    mocks.paymentFindUnique.mockResolvedValue(customPayment);
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 300 + 80 * 15,
      metadata: { plan: "custom", pageCount: "15", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_custom",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(true);
    mocks.processPaymentAndGenerateBook.mockResolvedValue("book_custom");
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "salt" });
    mocks.readCheckoutClaimCookie.mockReturnValue(null);

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_custom")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({
        plan: "custom",
        pageCount: 15,
        type: "initial",
      })
    );
    expect(json.data.status).toBe("paid");
  });

  it("payment.status stays pending on mismatch (Webhook can still process)", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...BASE_PAYMENT });
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 9999,
      metadata: { plan: "premium", pageCount: "10", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_test",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: false, reason: "amount" });

    const { GET } = await import("@/app/api/checkout/verify/route");
    await GET(new Request("http://localhost/api/checkout/verify?session_id=cs_test"));

    // Crucially, payment.status must NOT be changed to "failed"
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });
});
