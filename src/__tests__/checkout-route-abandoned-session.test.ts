import { afterEach, describe, expect, it, vi } from "vitest";

// UX-01: a buyer who pressed "back" on Stripe Checkout left a pending Payment
// behind, and every later checkout for that interview was refused with
// "すでに決済処理中です" forever. These pin the retry behavior of the route.

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  bookFindUnique: vi.fn(),
  bookFindFirst: vi.fn(async (): Promise<{ id: string } | null> => null),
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
    book: { findUnique: mocks.bookFindUnique, findFirst: mocks.bookFindFirst },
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

vi.mock("@/lib/bookOwnership", async () => {
  const actual = await vi.importActual<typeof import("@/lib/bookOwnership")>(
    "@/lib/bookOwnership"
  );
  return {
    assertCanEditBook: mocks.assertCanEditBook,
    hashCheckoutClaimToken: actual.hashCheckoutClaimToken,
    createCheckoutClaimCookie: vi.fn((sessionId: string, token: string) => ({
      name: `ehon_checkout_claim_${sessionId}`,
      value: token,
      options: { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 },
    })),
    createCheckoutClaimToken: vi.fn(() => "claim-new"),
  };
});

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
  pageCount: 10,
  amountYen: 980,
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
      amount_total: 980,
      currency: "jpy",
      expires_at: FUTURE,
      ...session,
    });
    mocks.checkoutExpire.mockResolvedValue({ id: "cs_test_old", status: "expired" });
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_new",
      url: "https://checkout.stripe.com/c/new",
      amount_total: 980,
      currency: "jpy",
    });
    mocks.paymentCreate.mockResolvedValue({ id: "pay_new" });
  }

  it("returns the same Stripe page for the same purchase, rotates stored claim hash, and re-issues raw cookie", async () => {
    givenAbandonedCheckout({});
    const { hashCheckoutClaimToken } = await import("@/lib/bookOwnership");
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
    // D1 only ever stores the hashed verifier; the raw token goes only to the HttpOnly cookie.
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_old", status: "pending" },
      data: { ownerClaimToken: hashCheckoutClaimToken("claim-new") },
    });
    expect(response.headers.get("set-cookie")).toContain("ehon_checkout_claim_cs_test_old=claim-new");
  });

  it("expires the old session and starts a new one when the buyer changed the plan", async () => {
    givenAbandonedCheckout({});
    mocks.checkoutCreate.mockResolvedValueOnce({
      id: "cs_test_new",
      url: "https://checkout.stripe.com/c/new",
      amount_total: 1480,
      currency: "jpy",
    });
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

  // Second review (2026-10-27): with no payment left blocking (e.g. a partial
  // book is refunded), a stale tab could still buy a book that could only fail
  // and be refunded. The interview's live book answers instead.
  it("sends a buyer whose interview already has a live book to it, without starting a checkout", async () => {
    givenAbandonedCheckout({});
    mocks.bookFindFirst.mockResolvedValueOnce({ id: "clxlivebookabcdefghijkl" });
    const { POST } = await import("@/app/api/checkout/route");

    const response = await POST(checkoutRequest());
    const json = await response.json();

    expect(json).toEqual({ success: true, data: { bookId: "clxlivebookabcdefghijkl" } });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    expect(mocks.checkoutExpire).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  // Adversarial review (2026-10-27): the lookup had no type, so a pending
  // regeneration could be expired to make way for a second first purchase.
  it("only an initial checkout of this interview can block a new one, newest first", async () => {
    givenAbandonedCheckout({});
    const { POST } = await import("@/app/api/checkout/route");

    await POST(checkoutRequest());

    expect(mocks.paymentFindFirst).toHaveBeenCalledWith({
      where: { interviewId: INTERVIEW_ID, type: "initial", status: { in: ["pending", "paid"] } },
      orderBy: { createdAt: "desc" },
    });
  });

  it("does not send a buyer who switched to English back to the Japanese session", async () => {
    givenAbandonedCheckout({ metadata: {} });
    const { POST } = await import("@/app/api/checkout/route");

    const request = checkoutRequest();
    request.headers.set("x-locale", "en");
    const response = await POST(request);
    const json = await response.json();

    expect(json.data).toEqual({ checkoutUrl: "https://checkout.stripe.com/c/new" });
    expect(mocks.checkoutExpire).toHaveBeenCalledWith("cs_test_old");
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ locale: "en" }) })
    );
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
