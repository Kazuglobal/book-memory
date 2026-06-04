import { describe, it, expect } from "vitest";
import { PRICING_PLANS, CUSTOM_PLAN_CONFIG } from "@/lib/constants";
import type { PricingPlan } from "@/lib/constants";

/**
 * Tests for checkout/payment logic (pure functions only, no DB/Stripe calls).
 * These validate the business rules that the checkout API enforces.
 */

// --- Business logic helpers that will be implemented in src/lib/checkout.ts ---

describe("Checkout business logic", () => {
  // Creates the checkout request validation result
  async function validateCheckoutRequest(params: {
    interviewId?: string;
    illustrationStyle: string;
    plan: string;
    email: string;
    type?: "initial" | "regenerate";
    bookId?: string;
  }): Promise<{ valid: boolean; error?: string }> {
    const { validateCheckoutRequest: validate } = await import(
      "@/lib/checkout"
    );
    return validate(params);
  }

  it("should accept valid checkout request", async () => {
    const result = await validateCheckoutRequest({
      interviewId: "clx1234567890abcdefghij",
      illustrationStyle: "watercolor",
      plan: "standard",
      email: "test@example.com",
    });
    expect(result.valid).toBe(true);
  });

  it("should reject invalid plan", async () => {
    const result = await validateCheckoutRequest({
      interviewId: "clx1234567890abcdefghij",
      illustrationStyle: "watercolor",
      plan: "ultra",
      email: "test@example.com",
    });
    expect(result.valid).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it("should reject invalid illustration style", async () => {
    const result = await validateCheckoutRequest({
      interviewId: "clx1234567890abcdefghij",
      illustrationStyle: "ghibli",
      plan: "light",
      email: "test@example.com",
    });
    expect(result.valid).toBe(false);
  });

  it("should reject invalid email", async () => {
    const result = await validateCheckoutRequest({
      interviewId: "clx1234567890abcdefghij",
      illustrationStyle: "watercolor",
      plan: "light",
      email: "",
    });
    expect(result.valid).toBe(false);
  });

  it("should reject invalid interviewId", async () => {
    const result = await validateCheckoutRequest({
      interviewId: "invalid",
      illustrationStyle: "watercolor",
      plan: "light",
      email: "test@example.com",
    });
    expect(result.valid).toBe(false);
  });

  it("should accept regenerate request with a source book id", async () => {
    const result = await validateCheckoutRequest({
      illustrationStyle: "watercolor",
      plan: "premium",
      email: "test@example.com",
      type: "regenerate",
      bookId: "clx1234567890abcdefghij",
    });
    expect(result.valid).toBe(true);
  });

  it("should reject regenerate request without a source book id", async () => {
    const result = await validateCheckoutRequest({
      illustrationStyle: "watercolor",
      plan: "premium",
      email: "test@example.com",
      type: "regenerate",
    });
    expect(result.valid).toBe(false);
    expect(result.error).toBe("無効な再生成元の絵本IDです");
  });
});

describe("Page count resolution", () => {
  async function getPageCountForPlan(
    plan: string,
    customPageCount?: number
  ): Promise<number | null> {
    const { getPageCountForPlan: resolve } = await import("@/lib/checkout");
    return resolve(plan, customPageCount);
  }

  it("should return 4 for light plan", async () => {
    expect(await getPageCountForPlan("light")).toBe(4);
  });

  it("should return 6 for standard plan", async () => {
    expect(await getPageCountForPlan("standard")).toBe(6);
  });

  it("should return 12 for premium plan", async () => {
    expect(await getPageCountForPlan("premium")).toBe(12);
  });

  it("should return null for invalid plan", async () => {
    expect(await getPageCountForPlan("free")).toBeNull();
  });

  it("should return customPageCount for custom plan", async () => {
    expect(await getPageCountForPlan("custom", 15)).toBe(15);
  });

  it("should return null for custom plan without customPageCount", async () => {
    expect(await getPageCountForPlan("custom")).toBeNull();
  });

  it("should return null for custom plan with out-of-range customPageCount", async () => {
    expect(await getPageCountForPlan("custom", 41)).toBeNull();
    expect(await getPageCountForPlan("custom", 3)).toBeNull();
  });
});

describe("Price resolution", () => {
  async function getPriceYenForPlan(
    plan: string,
    pageCount?: number
  ): Promise<number | null> {
    const { getPriceYenForPlan: resolve } = await import("@/lib/checkout");
    return resolve(plan, pageCount);
  }

  it("should return fixed price for light", async () => {
    expect(await getPriceYenForPlan("light")).toBe(1280);
  });

  it("should return fixed price for standard", async () => {
    expect(await getPriceYenForPlan("standard")).toBe(2480);
  });

  it("should return fixed price for premium", async () => {
    expect(await getPriceYenForPlan("premium")).toBe(3980);
  });

  it("should return dynamic price for custom (13 pages, min)", async () => {
    expect(await getPriceYenForPlan("custom", 13)).toBe(4280);
  });

  it("should return dynamic price for custom (15 pages)", async () => {
    expect(await getPriceYenForPlan("custom", 15)).toBe(4880);
  });

  it("should return dynamic price for custom (40 pages, max)", async () => {
    expect(await getPriceYenForPlan("custom", 40)).toBe(12380);
  });

  it("should return null for custom without pageCount", async () => {
    expect(await getPriceYenForPlan("custom")).toBeNull();
  });

  it("should return null for invalid plan", async () => {
    expect(await getPriceYenForPlan("free")).toBeNull();
  });
});

describe("calculateCustomPriceYen", () => {
  async function calculateCustomPriceYen(pageCount: number): Promise<number> {
    const { calculateCustomPriceYen: calc } = await import("@/lib/constants");
    return calc(pageCount);
  }

  it("should compute base + per-page price for 4 pages", async () => {
    expect(await calculateCustomPriceYen(4)).toBe(
      CUSTOM_PLAN_CONFIG.basePriceYen + CUSTOM_PLAN_CONFIG.perPagePriceYen * 4
    );
  });

  it("should compute correct price for 13 pages (min)", async () => {
    expect(await calculateCustomPriceYen(13)).toBe(4280);
  });

  it("should compute correct price for 25 pages", async () => {
    expect(await calculateCustomPriceYen(25)).toBe(7880);
  });

  it("should compute correct price for 40 pages (max)", async () => {
    expect(await calculateCustomPriceYen(40)).toBe(12380);
  });
});

describe("validateCheckoutRequest - custom plan", () => {
  async function validate(params: Record<string, unknown>) {
    const { validateCheckoutRequest } = await import("@/lib/checkout");
    return validateCheckoutRequest(params as unknown as Parameters<typeof validateCheckoutRequest>[0]);
  }

  it("should accept custom plan with valid customPageCount", async () => {
    const result = await validate({
      interviewId: "clx1234567890abcdefghij",
      illustrationStyle: "watercolor",
      plan: "custom",
      customPageCount: 15,
      email: "test@example.com",
    });
    expect(result.valid).toBe(true);
  });

  it("should reject custom plan without customPageCount", async () => {
    const result = await validate({
      interviewId: "clx1234567890abcdefghij",
      illustrationStyle: "watercolor",
      plan: "custom",
      email: "test@example.com",
    });
    expect(result.valid).toBe(false);
  });

  it("should reject custom plan with out-of-range customPageCount", async () => {
    const result = await validate({
      interviewId: "clx1234567890abcdefghij",
      illustrationStyle: "watercolor",
      plan: "custom",
      customPageCount: 41,
      email: "test@example.com",
    });
    expect(result.valid).toBe(false);
  });

  it("should reject custom plan with non-integer customPageCount", async () => {
    const result = await validate({
      interviewId: "clx1234567890abcdefghij",
      illustrationStyle: "watercolor",
      plan: "custom",
      customPageCount: 5.5,
      email: "test@example.com",
    });
    expect(result.valid).toBe(false);
  });
});

describe("assertPaymentMatchesStripeSession", () => {
  function makeSession(overrides: Record<string, unknown> = {}) {
    return {
      amount_total: 500,
      payment_intent: null,
      ...overrides,
    };
  }

  function makePayment(overrides: Record<string, unknown> = {}) {
    return {
      plan: "standard",
      pageCount: 6,
      amountYen: 500,
      illustrationStyle: "watercolor",
      type: "initial",
      sourceBookId: null,
      ...overrides,
    };
  }

  function makeMetadata(overrides: Record<string, string> = {}) {
    return {
      plan: "standard",
      pageCount: "6",
      illustrationStyle: "watercolor",
      type: "initial",
      ...overrides,
    };
  }

  async function assertMatch(
    payment: ReturnType<typeof makePayment>,
    session: ReturnType<typeof makeSession>,
    metadata: Record<string, string> | null
  ) {
    const { assertPaymentMatchesStripeSession } = await import("@/lib/checkout");
    return assertPaymentMatchesStripeSession(
      payment as Parameters<typeof assertPaymentMatchesStripeSession>[0],
      session as Parameters<typeof assertPaymentMatchesStripeSession>[1],
      metadata
    );
  }

  it("should return ok for matching standard payment", async () => {
    const result = await assertMatch(makePayment(), makeSession(), makeMetadata());
    expect(result.ok).toBe(true);
  });

  it("should fail with plan reason when metadata.plan differs", async () => {
    const result = await assertMatch(
      makePayment(),
      makeSession(),
      makeMetadata({ plan: "premium" })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("plan");
  });

  it("should fail with pageCount reason when metadata.pageCount differs", async () => {
    const result = await assertMatch(
      makePayment(),
      makeSession(),
      makeMetadata({ pageCount: "10" })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("pageCount");
  });

  it("should fail with amount reason when session.amount_total differs", async () => {
    const result = await assertMatch(
      makePayment(),
      makeSession({ amount_total: 980 }),
      makeMetadata()
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("amount");
  });

  it("should fail with style reason when metadata.illustrationStyle differs", async () => {
    const result = await assertMatch(
      makePayment(),
      makeSession(),
      makeMetadata({ illustrationStyle: "manga" })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("style");
  });

  it("should fail with type reason when metadata.type differs from payment.type", async () => {
    const result = await assertMatch(
      makePayment({ type: "regenerate" }),
      makeSession(),
      makeMetadata({ type: "initial" })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("type");
  });

  it("should fail with sourceBook reason for regenerate when bookId differs", async () => {
    const result = await assertMatch(
      makePayment({
        type: "regenerate",
        sourceBookId: "clsrc123456789012345678",
        plan: "standard",
        pageCount: 6,
        amountYen: 500,
      }),
      makeSession(),
      makeMetadata({
        type: "regenerate",
        bookId: "cldifferent01234567890",
      })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("sourceBook");
  });

  it("should return ok for matching custom plan payment", async () => {
    const result = await assertMatch(
      makePayment({ plan: "custom", pageCount: 15, amountYen: 1500 }),
      makeSession({ amount_total: 1500 }),
      makeMetadata({ plan: "custom", pageCount: "15" })
    );
    expect(result.ok).toBe(true);
  });

  it("should succeed when DB amountYen and Stripe amount_total agree (source-of-truth: DB)", async () => {
    // If both DB and Stripe agree on the amount, the payment is valid regardless
    // of whether the amount matches the current pricing formula.
    const result = await assertMatch(
      makePayment({ plan: "custom", pageCount: 15, amountYen: 9999 }),
      makeSession({ amount_total: 9999 }),
      makeMetadata({ plan: "custom", pageCount: "15" })
    );
    expect(result.ok).toBe(true);
  });

  it("backward compat: missing metadata.type for initial payment returns ok", async () => {
    const meta = makeMetadata();
    const { type: _type, ...metaWithoutType } = meta;
    const result = await assertMatch(
      makePayment({ type: "initial" }),
      makeSession(),
      metaWithoutType
    );
    expect(result.ok).toBe(true);
  });

  it("backward compat: missing metadata.type for regenerate payment fails with type reason", async () => {
    const meta = makeMetadata({ type: "regenerate", bookId: "clsrc123456789012345678" });
    const { type: _type, ...metaWithoutType } = meta;
    const result = await assertMatch(
      makePayment({ type: "regenerate", sourceBookId: "clsrc123456789012345678" }),
      makeSession(),
      metaWithoutType as Record<string, string>
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("type");
  });
});

describe("Webhook idempotency logic", () => {
  async function shouldProcessWebhook(
    paymentStatus: string
  ): Promise<boolean> {
    const { shouldProcessWebhook: check } = await import("@/lib/checkout");
    return check(paymentStatus);
  }

  it("should process pending payment", async () => {
    expect(await shouldProcessWebhook("pending")).toBe(true);
  });

  it("should NOT re-process already paid payment", async () => {
    expect(await shouldProcessWebhook("paid")).toBe(false);
  });

  it("should NOT re-process refunded payment", async () => {
    expect(await shouldProcessWebhook("refunded")).toBe(false);
  });

  it("should NOT re-process failed payment", async () => {
    expect(await shouldProcessWebhook("failed")).toBe(false);
  });
});

describe("Plan recommendation", () => {
  async function recommendPlan(
    answerCount: number
  ): Promise<PricingPlan> {
    const { recommendPlan: rec } = await import("@/lib/checkout");
    return rec(answerCount);
  }

  it("should recommend light for 3 answers", async () => {
    expect(await recommendPlan(3)).toBe("light");
  });

  it("should recommend standard for 6 answers", async () => {
    expect(await recommendPlan(6)).toBe("standard");
  });

  it("should recommend premium for 9 answers", async () => {
    expect(await recommendPlan(9)).toBe("premium");
  });
});

describe("Checkout redirect target", () => {
  async function getCheckoutRedirectTarget(data?: {
    bookId?: string;
    checkoutUrl?: string;
  }): Promise<string | null> {
    const { getCheckoutRedirectTarget: getTarget } = await import(
      "@/lib/checkout"
    );
    return getTarget(data);
  }

  it("should prioritize an existing generated book over a checkout URL", async () => {
    expect(
      await getCheckoutRedirectTarget({
        bookId: "book_123",
        checkoutUrl: "https://checkout.stripe.com/session",
      })
    ).toBe("/book/book_123");
  });

  it("should return the checkout URL when no existing book is available", async () => {
    expect(
      await getCheckoutRedirectTarget({
        checkoutUrl: "https://checkout.stripe.com/session",
      })
    ).toBe("https://checkout.stripe.com/session");
  });

  it("should return null when neither redirect target exists", async () => {
    expect(await getCheckoutRedirectTarget({})).toBeNull();
  });
});

describe("Checkout success page status mapping", () => {
  async function getCheckoutSuccessPageStatus(paymentStatus: string): Promise<string> {
    const { getCheckoutSuccessPageStatus: getStatus } = await import(
      "@/lib/checkout"
    );
    return getStatus(paymentStatus);
  }

  it("should treat refunded payment as refunded UI state", async () => {
    expect(await getCheckoutSuccessPageStatus("refunded")).toBe("refunded");
  });

  it("should map integrity mismatch to an integrity_error UI state", async () => {
    expect(
      await getCheckoutSuccessPageStatus("paid_integrity_mismatch")
    ).toBe("integrity_error");
  });

  it("should treat generation failure as a distinct UI state", async () => {
    expect(await getCheckoutSuccessPageStatus("paid_generation_failed")).toBe(
      "generation_failed"
    );
  });

  it("should keep pending payments in processing UI state", async () => {
    expect(await getCheckoutSuccessPageStatus("pending")).toBe("processing");
  });
});

describe("Checkout success copy", () => {
  async function getCheckoutSuccessProcessingMessage(isRegenerate: boolean): Promise<string> {
    const { getCheckoutSuccessProcessingMessage: getMessage } = await import(
      "@/lib/checkout"
    );
    return getMessage(isRegenerate);
  }

  it("should show the initial generation message by default", async () => {
    expect(await getCheckoutSuccessProcessingMessage(false)).toBe(
      "決済が完了しました！\n絵本を準備しています..."
    );
  });

  it("should show the regenerate message when regen=true", async () => {
    expect(await getCheckoutSuccessProcessingMessage(true)).toBe(
      "決済が完了しました！\n絵本を再生成しています..."
    );
  });
});
