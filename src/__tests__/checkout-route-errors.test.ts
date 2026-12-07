import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  checkoutCreate: vi.fn(),
  checkoutExpire: vi.fn(),
  getBaseUrl: vi.fn(() => "http://127.0.0.1:3000"),
  getStripeTaxMode: vi.fn(() => "manual"),
  assertCanEditInterview: vi.fn(),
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

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        create: mocks.checkoutCreate,
        expire: mocks.checkoutExpire,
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
    mocks.assertCanEditInterview.mockResolvedValue(true);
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
        "決済の設定に問題があり、いまお支払いを始められません。お手数ですが、時間をおいてもう一度お試しください。",
    });
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it.each([
    { amount_total: 2480, currency: "jpy" },
    { amount_total: 980, currency: "usd" },
    { amount_total: null, currency: "jpy" },
  ])("expires a new session with an unexpected total or currency ($amount_total $currency)", async (stripeTotal) => {
    mocks.getStripeTaxMode.mockReturnValue("manual");
    mocks.interviewFindUnique.mockResolvedValue({ id: "clxinterviewabcdefghij", status: "completed" });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_wrong_total",
      url: "https://checkout.stripe.com/wrong-total",
      ...stripeTotal,
    });
    mocks.checkoutExpire.mockResolvedValue({ status: "expired" });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(new Request("http://localhost:3000/api/checkout", {
      method: "POST",
      body: JSON.stringify({
        interviewId: "clxinterviewabcdefghij",
        illustrationStyle: "storybook",
        plan: "standard",
        email: "reader@example.com",
      }),
    }));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ success: false });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mocks.checkoutExpire).toHaveBeenCalledWith("cs_wrong_total");
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });
});

describe("checkout route - custom plan validation", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 400 when custom plan is missing customPageCount", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "custom",
          email: "test@example.com",
        }),
      })
    );
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.success).toBe(false);
  });

  it("returns 400 for malformed checkout JSON without touching Stripe", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: "{",
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.success).toBe(false);
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("returns 400 when email exceeds the maximum address length", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "light",
          email: `${"a".repeat(245)}@example.com`,
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "有効なメールアドレスを入力してください",
    });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
  });

  it("returns the English error message when the request locale is en", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { cookie: "NEXT_LOCALE=en" },
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "light",
          email: `${"a".repeat(245)}@example.com`,
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "Please enter a valid email address.",
    });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
  });

  it("returns the English error message when the x-locale header is en", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { "x-locale": "en" },
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "custom",
          customPageCount: 41,
          email: "test@example.com",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error:
        "For the custom plan, please specify a whole number of pages between 17 and 30.",
    });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
  });

  it("returns 400 when customPageCount is out of range (41)", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "custom",
          customPageCount: 41,
          email: "test@example.com",
        }),
      })
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 when customPageCount is out of range (3)", async () => {
    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "custom",
          customPageCount: 3,
          email: "test@example.com",
        }),
      })
    );
    expect(response.status).toBe(400);
  });

  it("creates checkout with price_data and unit_amount for custom plan (20 pages)", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_custom",
      url: "https://checkout.stripe.com/custom",
      amount_total: 1800,
      currency: "jpy",
    });
    mocks.paymentCreate.mockResolvedValue({ id: "pay_custom" });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "custom",
          customPageCount: 20,
          email: "test@example.com",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              unit_amount: 1800,
            }),
          }),
        ],
      })
    );
    expect(mocks.paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          plan: "custom",
          pageCount: 20,
          amountYen: 1800,
        }),
      })
    );
  });

  it.each([
    { taxBehavior: "inclusive", expectedStatus: 200 },
    { taxBehavior: "exclusive", expectedStatus: 503 },
  ])("accepts a fixed price with Stripe Tax only when tax is included ($taxBehavior)", async ({ taxBehavior, expectedStatus }) => {
    mocks.getStripeTaxMode.mockReturnValue("automatic");
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_tax",
      url: "https://checkout.stripe.com/tax",
      amount_total: 980,
      currency: "jpy",
      line_items: { data: [{ price: { tax_behavior: taxBehavior } }] },
    });
    mocks.paymentCreate.mockResolvedValue({ id: "pay_tax" });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "standard",
          email: "test@example.com",
        }),
      })
    );

    expect(response.status).toBe(expectedStatus);
    expect(mocks.checkoutExpire).toHaveBeenCalledTimes(expectedStatus === 503 ? 1 : 0);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        automatic_tax: { enabled: true },
        currency: "jpy",
        adaptive_pricing: { enabled: false },
        expand: ["line_items"],
      })
    );
  });

  it("adds inclusive tax_behavior to custom price_data when automatic tax is enabled", async () => {
    mocks.getStripeTaxMode.mockReturnValue("automatic");
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_custom_tax",
      url: "https://checkout.stripe.com/custom-tax",
      amount_total: 1800,
      currency: "jpy",
    });
    mocks.paymentCreate.mockResolvedValue({ id: "pay_custom_tax" });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "custom",
          customPageCount: 20,
          email: "test@example.com",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        automatic_tax: { enabled: true },
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              unit_amount: 1800,
              tax_behavior: "inclusive",
            }),
          }),
        ],
      })
    );
  });

  it("does not add tax_behavior to custom price_data in manual tax mode", async () => {
    mocks.getStripeTaxMode.mockReturnValue("manual");
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_custom_manual",
      url: "https://checkout.stripe.com/custom-manual",
      amount_total: 1800,
      currency: "jpy",
    });
    mocks.paymentCreate.mockResolvedValue({ id: "pay_custom_manual" });

    const { POST } = await import("@/app/api/checkout/route");
    await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          interviewId: "clxinterviewabcdefghij",
          illustrationStyle: "watercolor",
          plan: "custom",
          customPageCount: 20,
          email: "test@example.com",
        }),
      })
    );

    const createArgs = mocks.checkoutCreate.mock.calls[0][0];
    expect(createArgs.line_items[0].price_data).not.toHaveProperty("tax_behavior");
    expect(createArgs).not.toHaveProperty("automatic_tax");
  });

  it("conceals completed interviews from non-owners during initial checkout", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditInterview.mockResolvedValue(false);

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

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "インタビューが見つかりません",
    });
    expect(mocks.paymentFindFirst).not.toHaveBeenCalled();
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });
});
