import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  paymentFindUnique: vi.fn(),
  shouldProcessWebhook: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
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
    },
  },
}));

vi.mock("@/lib/checkout", () => ({
  shouldProcessWebhook: mocks.shouldProcessWebhook,
}));

vi.mock("@/lib/processPayment", () => ({
  processPaymentAndGenerateBook: mocks.processPaymentAndGenerateBook,
}));

describe("stripe webhook route", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("accepts regenerate metadata without interviewId and forwards sourceBookId", async () => {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_regen",
          metadata: {
            type: "regenerate",
            bookId: "source_book",
            illustrationStyle: "storybook",
            plan: "premium",
            pageCount: "10",
          },
          payment_intent: "pi_regen",
        },
      },
    });
    mocks.paymentFindUnique.mockResolvedValue({
      id: "pay_regen",
      interviewId: "clxinterviewabcdefghij",
      sourceBookId: "source_book",
      status: "pending",
    });
    mocks.shouldProcessWebhook.mockReturnValue(true);

    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const response = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith({
      paymentId: "pay_regen",
      stripePaymentIntentId: "pi_regen",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "storybook",
      plan: "premium",
      pageCount: 10,
      type: "regenerate",
      sourceBookId: "source_book",
    });
    expect(json).toEqual({ received: true });
  });

  it("ignores regenerate sessions that are missing source book metadata", async () => {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_regen_invalid",
          metadata: {
            type: "regenerate",
            illustrationStyle: "storybook",
            plan: "premium",
            pageCount: "10",
          },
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
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.paymentFindUnique).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    expect(json).toEqual({ received: true });
  });
});
