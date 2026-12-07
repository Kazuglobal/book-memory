// Stripe Checkout に表示されるカスタムプランの商品名・説明の locale 化
// - ja（既定・locale 無指定）は従来文言とバイト単位で同一
// - en リクエストでは英語の name / description を送る
// - 固定プラン（light/standard/premium）は Stripe Price ID 参照のため product_data 自体を送らない

import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  checkoutCreate: vi.fn(),
  assertCanEditInterview: vi.fn(),
  createCheckoutClaimToken: vi.fn(),
  createCheckoutClaimCookie: vi.fn(),
  getBaseUrl: vi.fn(() => "http://127.0.0.1:3000"),
  getStripeTaxMode: vi.fn(() => "manual"),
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
      findFirst: vi.fn(async () => null),
    },
  },
}));

vi.mock("@/lib/appConfig", () => ({
  getBaseUrl: mocks.getBaseUrl,
  getStripeTaxMode: mocks.getStripeTaxMode,
}));

vi.mock("@/lib/interviewOwnership", () => ({
  assertCanEditInterview: mocks.assertCanEditInterview,
}));

vi.mock("@/lib/bookOwnership", async () => {
  const actual = await vi.importActual<typeof import("@/lib/bookOwnership")>(
    "@/lib/bookOwnership"
  );
  return {
    ...actual,
    assertCanEditBook: vi.fn(),
    createCheckoutClaimToken: mocks.createCheckoutClaimToken,
    createCheckoutClaimCookie: mocks.createCheckoutClaimCookie,
  };
});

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
    standard: "price_standard",
    premium: "price_premium",
  }),
}));

const INTERVIEW_ID = "clxinterviewabcdefghij";

function setupCheckoutMocks(amountYen = 1800) {
  mocks.interviewFindUnique.mockResolvedValue({
    id: INTERVIEW_ID,
    status: "completed",
    ownerTokenSalt: "salt_123",
  });
  mocks.assertCanEditInterview.mockResolvedValue(true);
  mocks.paymentFindFirst.mockResolvedValue(null);
  mocks.checkoutCreate.mockResolvedValue({
    id: "cs_test_product_data",
    url: "https://checkout.stripe.com/product-data",
    amount_total: amountYen,
    currency: "jpy",
  });
  mocks.paymentCreate.mockResolvedValue({ id: "pay_product_data" });
  mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
  mocks.createCheckoutClaimCookie.mockReturnValue({
    name: "ehon_checkout_claim_cs_test_product_data",
    value: "claim-token",
    options: { httpOnly: true, sameSite: "lax", path: "/" },
  });
}

function buildRequest(
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
) {
  return new Request("http://localhost:3000/api/checkout", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

const CUSTOM_PLAN_BODY = {
  interviewId: INTERVIEW_ID,
  illustrationStyle: "watercolor",
  plan: "custom",
  customPageCount: 20,
  email: "reader@example.com",
};

describe("checkout route: custom plan product_data locale", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("sends the unchanged Japanese name/description for default (ja) requests", async () => {
    setupCheckoutMocks();

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(buildRequest(CUSTOM_PLAN_BODY));

    expect(response.status).toBe(200);
    const createArgs = mocks.checkoutCreate.mock.calls[0][0];
    expect(createArgs.line_items[0].price_data.product_data).toEqual({
      name: "おもいだな カスタム (20ページ)",
      description: "ご指定ページ数で生成",
    });
  });

  it("sends the English name/description when x-locale is en", async () => {
    setupCheckoutMocks();

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      buildRequest(CUSTOM_PLAN_BODY, { "x-locale": "en" })
    );

    expect(response.status).toBe(200);
    const createArgs = mocks.checkoutCreate.mock.calls[0][0];
    expect(createArgs.line_items[0].price_data.product_data).toEqual({
      name: "Omoidana Custom (20 pages)",
      description: "Generated with your chosen page count",
    });
  });

  it("sends no product_data for fixed plans (Stripe Price ID reference)", async () => {
    setupCheckoutMocks(980);

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      buildRequest(
        {
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          plan: "standard",
          email: "reader@example.com",
        },
        { "x-locale": "en" }
      )
    );

    expect(response.status).toBe(200);
    const createArgs = mocks.checkoutCreate.mock.calls[0][0];
    expect(createArgs.line_items[0]).toEqual({
      price: "price_standard",
      quantity: 1,
    });
    expect(createArgs.line_items[0]).not.toHaveProperty("price_data");
  });
});
