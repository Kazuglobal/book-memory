import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  bookFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  checkoutCreate: vi.fn(),
  getBaseUrl: vi.fn(() => "http://127.0.0.1:3000"),
  getStripeTaxMode: vi.fn(() => "manual"),
  assertCanEditInterview: vi.fn(),
  assertCanEditBook: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: { findUnique: mocks.interviewFindUnique },
    book: { findUnique: mocks.bookFindUnique },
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

vi.mock("@/lib/bookOwnership", () => ({
  assertCanEditBook: mocks.assertCanEditBook,
  createCheckoutClaimCookie: vi.fn(() => ({
    name: "ehon_checkout_claim_cs_test",
    value: "claim",
    options: { httpOnly: true, sameSite: "lax", path: "/", maxAge: 1 },
  })),
  createCheckoutClaimToken: vi.fn(() => "claim-token"),
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: { sessions: { create: mocks.checkoutCreate } },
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
    });
    // The DB partial unique index rejects the second pending insert.
    mocks.paymentCreate.mockRejectedValue(
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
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

    expect(response.status).toBe(409);
    expect(json).toEqual({
      success: false,
      error: "すでに決済処理中です",
    });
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
