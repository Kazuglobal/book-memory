import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  checkoutCreate: vi.fn(),
  getBaseUrl: vi.fn(() => "http://127.0.0.1:3000"),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: {
      findUnique: mocks.interviewFindUnique,
    },
    payment: {
      findFirst: mocks.paymentFindFirst,
      create: mocks.paymentCreate,
    },
    book: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/appConfig", () => ({
  getBaseUrl: mocks.getBaseUrl,
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        create: mocks.checkoutCreate,
      },
    },
  }),
  getStripePrices: () => ({
    light: "price_light",
    standard: "price_1TKJ4cC4XG5f5gwP7FigOuz5",
    premium: "price_premium",
  }),
}));

describe("checkout route Stripe configuration errors", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns an actionable error when Stripe key mode and Price ID mode do not match", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockRejectedValue(
      new Error(
        "No such price: 'price_1TKJ4cC4XG5f5gwP7FigOuz5'; a similar object exists in test mode, but a live mode key was used to make this request."
      )
    );

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "storybook",
          plan: "standard",
          email: "reader@example.com",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json).toEqual({
      success: false,
      error:
        "Stripeの設定が本番/テスト環境で一致していません。STRIPE_SECRET_KEY と STRIPE_PRICE_* を同じモードでそろえてください。",
    });
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });
});
