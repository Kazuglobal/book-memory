import { afterEach, describe, expect, it, vi } from "vitest";

// UX-01: a buyer who pressed "back" on Stripe Checkout left a pending Payment
// behind, and every later checkout for that interview was refused with
// "すでに決済処理中です" forever. These pin the retry behavior of the route.

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  bookFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentCreate: vi.fn(),
  paymentUpdateMany: vi.fn(),
  checkoutCreate: vi.fn(),
  checkoutExpire: vi.fn(),
  checkoutRetrieve: vi.fn(),
  assertCanEditInterview: vi.fn(),
  assertCanEditBook: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: { findUnique: mocks.interviewFindUnique },
    book: { findUnique: mocks.bookFindUnique },
    payment: {
      findFirst: mocks.paymentFindFirst,
      findUnique: mocks.paymentFindUnique,
      create: mocks.paymentCreate,
      updateMany: mocks.paymentUpdateMany,
    },
  },
}));

vi.mock("@/lib/appConfig", () => ({
  getBaseUrl: () => "http://127.0.0.1:3000",
  getStripeTaxMode: () => "manual",
}));

vi.mock("@/lib/interviewOwnership", () => ({
  assertCanEditInterview: mocks.assertCanEditInterview,
}));

vi.mock("@/lib/bookOwnership", () => ({
  assertCanEditBook: mocks.assertCanEditBook,
  createCheckoutClaimCookie: vi.fn((sessionId: string, token: string) => ({
    name: `ehon_checkout_claim_${sessionId}`,
    value: token,
    options: { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 },
  })),
  createCheckoutClaimToken: vi.fn(() => "claim-new"),
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        create: mocks.checkoutCreate,
        expire: mocks.checkoutExpire,
        retrieve: mocks.checkoutRetrieve,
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
const FUTURE = Math.floor(Date.now() / 1000) + 60 * 60;

const pendingPayment = {
  id: "pay_old",
  interviewId: INTERVIEW_ID,
  status: "pending",
  bookId: null,
  stripeSessionId: "cs_test_old",
  shelfPackId: null,
  ownerClaimToken: "claim-old",
  email: "reader@example.com",
  type: "initial",
  illustrationStyle: "storybook",
  plan: "standard",
  pageCount: 6,
  amountYen: 2480,
  sourceBookId: null,
};

function checkoutRequest(overrides: Record<string, unknown> = {}) {
  return new Request("http://localhost:3000/api/checkout", {
    method: "POST",
    body: JSON.stringify({
      interviewId: INTERVIEW_ID,
      illustrationStyle: "storybook",
      plan: "standard",
      // Stored emails are lower-cased; the same buyer typing capitals must
      // still count as the same purchase.
      email: "Reader@Example.com",
      ...overrides,
    }),
  });
}

describe("checkout route: retry after an abandoned Stripe Checkout (UX-01)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  function givenAbandonedCheckout(session: Record<string, unknown>) {
    mocks.interviewFindUnique.mockResolvedValue({
      id: INTERVIEW_ID,
      status: "completed",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(pendingPayment);
    mocks.checkoutRetrieve.mockResolvedValue({
      id: "cs_test_old",
      status: "open",
      payment_status: "unpaid",
      url: "https://checkout.stripe.com/c/old",
      expires_at: FUTURE,
      ...session,
    });
    mocks.checkoutExpire.mockResolvedValue({ id: "cs_test_old", status: "expired" });
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_new",
      url: "https://checkout.stripe.com/c/new",
    });
    mocks.paymentCreate.mockResolvedValue({ id: "pay_new" });
  }

  it("returns the same Stripe page for the same purchase, without a second session", async () => {
    givenAbandonedCheckout({});
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest());
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { checkoutUrl: "https://checkout.stripe.com/c/old" },
    });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
    // The claim cookie is re-issued so /checkout/success can hand over the book.
    expect(response.headers.get("set-cookie")).toContain("ehon_checkout_claim_cs_test_old=claim-old");
  });

  it("expires the old session and starts a new one when the buyer changed the plan", async () => {
    givenAbandonedCheckout({});
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest({ plan: "premium" }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { checkoutUrl: "https://checkout.stripe.com/c/new" },
    });
    expect(mocks.checkoutExpire).toHaveBeenCalledWith("cs_test_old");
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_old", status: "pending" },
      data: { status: "failed" },
    });
    expect(mocks.checkoutCreate).toHaveBeenCalledTimes(1);
  });

  it("starts a new session after Stripe expired the abandoned one", async () => {
    givenAbandonedCheckout({ status: "expired", url: null });
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest());

    expect(response.status).toBe(200);
    expect(mocks.checkoutExpire).not.toHaveBeenCalled();
    expect(mocks.checkoutCreate).toHaveBeenCalledTimes(1);
  });

  it("sends a buyer whose earlier session was paid to the success page instead of charging again", async () => {
    givenAbandonedCheckout({ status: "complete", payment_status: "paid", url: null });
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest({ plan: "light" }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { verifySessionId: "cs_test_old" } });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
  });

  it("keeps refusing when Stripe cannot tell what happened to the earlier session", async () => {
    givenAbandonedCheckout({});
    mocks.checkoutRetrieve.mockRejectedValue(new Error("network down"));
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest());
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({ success: false, error: "すでに決済処理中です" });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
