import { describe, it, expect } from "vitest";
import { PRICING_PLANS } from "@/lib/constants";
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
    plan: string
  ): Promise<number | null> {
    const { getPageCountForPlan: resolve } = await import("@/lib/checkout");
    return resolve(plan);
  }

  it("should return 4 for light plan", async () => {
    expect(await getPageCountForPlan("light")).toBe(4);
  });

  it("should return 6 for standard plan", async () => {
    expect(await getPageCountForPlan("standard")).toBe(6);
  });

  it("should return 10 for premium plan", async () => {
    expect(await getPageCountForPlan("premium")).toBe(10);
  });

  it("should return null for invalid plan", async () => {
    expect(await getPageCountForPlan("free")).toBeNull();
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
