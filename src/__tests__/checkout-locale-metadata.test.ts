// D3: 決済経路の locale 伝播 — Stripe Checkout セッション metadata.locale の付与
// - en リクエストでは metadata.locale="en" が入る（initial / regenerate 両経路）
// - ja（既定）リクエストでは locale キー自体を付与しない（従来とバイト単位で同一）
// - assertPaymentMatchesStripeSession は locale を整合検証の対象にしない

import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  bookFindUnique: vi.fn(),
  checkoutCreate: vi.fn(),
  assertCanEditBook: vi.fn(),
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
      findUnique: mocks.bookFindUnique,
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
    assertCanEditBook: mocks.assertCanEditBook,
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
const SOURCE_BOOK_ID = "clxsourcebookabcdefghijk";

function setupInitialCheckoutMocks() {
  mocks.interviewFindUnique.mockResolvedValue({
    id: INTERVIEW_ID,
    status: "completed",
    ownerTokenSalt: "salt_123",
  });
  mocks.assertCanEditInterview.mockResolvedValue(true);
  mocks.paymentFindFirst.mockResolvedValue(null);
  mocks.checkoutCreate.mockResolvedValue({
    id: "cs_test_locale",
    url: "https://checkout.stripe.com/locale",
    amount_total: 980,
    currency: "jpy",
  });
  mocks.paymentCreate.mockResolvedValue({ id: "pay_locale" });
  mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
  mocks.createCheckoutClaimCookie.mockReturnValue({
    name: "ehon_checkout_claim_cs_test_locale",
    value: "claim-token",
    options: { httpOnly: true, sameSite: "lax", path: "/" },
  });
}

function buildInitialRequest(headers: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/checkout", {
    method: "POST",
    headers,
    body: JSON.stringify({
      interviewId: INTERVIEW_ID,
      illustrationStyle: "watercolor",
      plan: "standard",
      email: "reader@example.com",
    }),
  });
}

describe("checkout route: metadata.locale propagation (D3)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("adds metadata.locale='en' to the initial checkout session when x-locale is en", async () => {
    setupInitialCheckoutMocks();

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(buildInitialRequest({ "x-locale": "en" }));

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: {
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          plan: "standard",
          pageCount: "10",
          type: "initial",
          locale: "en",
        },
      })
    );
  });

  it("adds metadata.locale='en' from the NEXT_LOCALE cookie fallback", async () => {
    setupInitialCheckoutMocks();

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      buildInitialRequest({ cookie: "NEXT_LOCALE=en" })
    );

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ locale: "en" }),
      })
    );
  });

  it("omits the locale key entirely for default (ja) requests — byte-identical metadata", async () => {
    setupInitialCheckoutMocks();

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(buildInitialRequest());

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: {
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          plan: "standard",
          pageCount: "10",
          type: "initial",
        },
      })
    );
    expect(mocks.checkoutCreate.mock.calls[0][0].metadata).not.toHaveProperty(
      "locale"
    );
  });

  it("adds metadata.locale='en' to the regenerate checkout session as well", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: SOURCE_BOOK_ID,
      interviewId: INTERVIEW_ID,
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen_locale",
      url: "https://checkout.stripe.com/regen-locale",
      amount_total: 1480,
      currency: "jpy",
    });
    mocks.paymentCreate.mockResolvedValue({ id: "pay_regen_locale" });
    mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
    mocks.createCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_test_regen_locale",
      value: "claim-token",
      options: { httpOnly: true, sameSite: "lax", path: "/" },
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { "x-locale": "en" },
        body: JSON.stringify({
          type: "regenerate",
          bookId: SOURCE_BOOK_ID,
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: {
          interviewId: INTERVIEW_ID,
          illustrationStyle: "storybook",
          plan: "premium",
          pageCount: "16",
          type: "regenerate",
          bookId: SOURCE_BOOK_ID,
          locale: "en",
        },
      })
    );
  });
});

describe("assertPaymentMatchesStripeSession ignores metadata.locale (D3 厳守事項)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns ok for a matching payment even when metadata carries locale='en'", async () => {
    const { assertPaymentMatchesStripeSession } = await import("@/lib/checkout");

    const payment = {
      plan: "standard",
      pageCount: 6,
      amountYen: 2480,
      illustrationStyle: "watercolor",
      type: "initial",
      sourceBookId: null,
    };
    const session = {
      amount_total: 2480,
    } as Parameters<typeof assertPaymentMatchesStripeSession>[1];
    const metadata = {
      plan: "standard",
      pageCount: "6",
      illustrationStyle: "watercolor",
      type: "initial",
      locale: "en",
    };

    const result = assertPaymentMatchesStripeSession(payment, session, metadata);
    expect(result).toEqual({ ok: true });
  });
});
