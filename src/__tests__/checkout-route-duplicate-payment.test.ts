import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  bookFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  checkoutCreate: vi.fn(),
  checkoutExpire: vi.fn(),
  getBaseUrl: vi.fn(() => "http://127.0.0.1:3000"),
  getStripeTaxMode: vi.fn(() => "manual"),
  assertCanEditInterview: vi.fn(),
  assertCanEditBook: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: { findUnique: mocks.interviewFindUnique },
    book: { findUnique: mocks.bookFindUnique, findFirst: vi.fn(async () => null) },
    payment: {
      findFirst: mocks.paymentFindFirst,
      create: mocks.paymentCreate,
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
    createCheckoutClaimCookie: vi.fn(() => ({
      name: "ehon_checkout_claim_cs_test",
      value: "claim",
      options: { httpOnly: true, sameSite: "lax", path: "/", maxAge: 1 },
    })),
    createCheckoutClaimToken: vi.fn(() => "claim-token"),
  };
});

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: { create: mocks.checkoutCreate, expire: mocks.checkoutExpire },
    },
  }),
  getStripePrices: () => ({
    light: "price_light",
    standard: "price_standard",
    premium: "price_premium",
  }),
}));

describe("checkout route duplicate-payment race (P2002 backstop)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns a conflict (409) instead of 500 when a concurrent request already created the in-flight payment", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    // App-level guard passes (the racing request committed after this read).
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_dup",
      url: "https://checkout.stripe.com/dup",
      amount_total: 980,
      currency: "jpy",
    });
    // The DB partial unique index rejects the second pending insert.
    mocks.paymentCreate.mockRejectedValue(
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
    );
    mocks.checkoutExpire.mockResolvedValue({ id: "cs_test_dup", status: "expired" });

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

    expect(response.status).toBe(409);
    expect(json).toEqual({
      success: false,
      error: "すでに決済処理中です",
    });
    // The now-orphaned Stripe session (no Payment row) must be expired so it can
    // never be paid and stranded.
    expect(mocks.checkoutExpire).toHaveBeenCalledWith("cs_test_dup");
  });

  it("still returns a conflict even if expiring the orphaned session fails", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_dup2",
      url: "https://checkout.stripe.com/dup2",
      amount_total: 980,
      currency: "jpy",
    });
    mocks.paymentCreate.mockRejectedValue(
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
    );
    mocks.checkoutExpire.mockRejectedValue(new Error("already expired"));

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

    expect(response.status).toBe(409);
  });

  it("still surfaces non-unique-constraint create failures as 500", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_err",
      url: "https://checkout.stripe.com/err",
      amount_total: 980,
      currency: "jpy",
    });
    mocks.paymentCreate.mockRejectedValue(new Error("connection reset"));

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

    expect(response.status).toBe(500);
  });
});
