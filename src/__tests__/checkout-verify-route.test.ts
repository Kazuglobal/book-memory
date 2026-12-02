import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindUnique: vi.fn(),
  paymentUpdate: vi.fn(),
  paymentUpdateMany: vi.fn(),
  bookFindUnique: vi.fn(),
  interviewFindUnique: vi.fn(),
  stripeSessionsRetrieve: vi.fn(),
  assertPaymentMatchesStripeSession: vi.fn(),
  isValidPaymentType: vi.fn(),
  shouldProcessWebhook: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
  readCheckoutClaimCookie: vi.fn(),
  createBookOwnerCookie: vi.fn(),
  clearCheckoutClaimCookie: vi.fn(),
  assertCanEditBook: vi.fn(),
  assertCanEditInterview: vi.fn(),
  recoverStalledGeneration: vi.fn(),
}));

vi.mock("@/lib/generationRecovery", () => ({
  recoverStalledGeneration: mocks.recoverStalledGeneration,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findUnique: mocks.paymentFindUnique,
      update: mocks.paymentUpdate,
      updateMany: mocks.paymentUpdateMany,
    },
    book: {
      findUnique: mocks.bookFindUnique,
    },
    interview: {
      findUnique: mocks.interviewFindUnique,
    },
  },
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        retrieve: mocks.stripeSessionsRetrieve,
      },
    },
  }),
}));

vi.mock("@/lib/checkout", () => ({
  shouldProcessWebhook: mocks.shouldProcessWebhook,
  assertPaymentMatchesStripeSession: mocks.assertPaymentMatchesStripeSession,
}));

vi.mock("@/lib/validation", () => ({
  isValidPaymentType: mocks.isValidPaymentType,
}));

vi.mock("@/lib/processPayment", () => ({
  processPaymentAndGenerateBook: mocks.processPaymentAndGenerateBook,
}));

vi.mock("@/lib/bookOwnership", async () => {
  const actual = await vi.importActual<typeof import("@/lib/bookOwnership")>(
    "@/lib/bookOwnership"
  );
  return {
    CHECKOUT_CLAIM_TTL_MS: actual.CHECKOUT_CLAIM_TTL_MS,
    isCheckoutClaimWindowOpen: actual.isCheckoutClaimWindowOpen,
    hashCheckoutClaimToken: actual.hashCheckoutClaimToken,
    matchesCheckoutClaimToken: actual.matchesCheckoutClaimToken,
    readCheckoutClaimCookie: mocks.readCheckoutClaimCookie,
    createBookOwnerCookie: mocks.createBookOwnerCookie,
    clearCheckoutClaimCookie: mocks.clearCheckoutClaimCookie,
    assertCanEditBook: mocks.assertCanEditBook,
  };
});

vi.mock("@/lib/interviewOwnership", () => ({
  assertCanEditInterview: mocks.assertCanEditInterview,
}));

const BASE_PAYMENT = {
  id: "pay_1",
  interviewId: "clxinterviewabcdefghij",
  illustrationStyle: "storybook",
  plan: "premium",
  pageCount: 12,
  amountYen: 3980,
  type: "initial",
  sourceBookId: null,
  status: "pending",
  bookId: null,
  ownerClaimToken: null,
  // Recent by default so the integrity-mismatch grace window has not elapsed.
  createdAt: new Date(),
};

describe("checkout verify route: integrity check in fallback path", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns status:error and does NOT call processPayment when mismatch", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...BASE_PAYMENT });
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 9999, // mismatch
      metadata: { plan: "premium", pageCount: "12", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_test",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: false, reason: "amount" });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { status: "error" } });
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    // payment.status must NOT be updated (stay pending for Webhook retry)
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("returns status:error when payment.type is invalid", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...BASE_PAYMENT, type: "unknown" });
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 3980,
      metadata: { plan: "premium", pageCount: "12", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_test",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(false);

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { status: "error" } });
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("does not process payment when Stripe session is not paid", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...BASE_PAYMENT });
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "unpaid",
      amount_total: 3980,
      metadata: { plan: "premium", pageCount: "12", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_test",
    });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { status: "pending" } });
    expect(mocks.assertPaymentMatchesStripeSession).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("calls processPayment when all fields match for custom plan", async () => {
    const customPayment = {
      ...BASE_PAYMENT,
      plan: "custom",
      pageCount: 15,
      amountYen: 4880,
      type: "initial",
    };
    mocks.paymentFindUnique.mockResolvedValue(customPayment);
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 4880,
      metadata: { plan: "custom", pageCount: "15", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_custom",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(true);
    mocks.processPaymentAndGenerateBook.mockResolvedValue("book_custom");
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "salt" });
    mocks.readCheckoutClaimCookie.mockReturnValue(null);
    mocks.interviewFindUnique.mockResolvedValue({ ownerTokenSalt: "interview_salt" });
    mocks.assertCanEditInterview.mockResolvedValue(false);

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_custom")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({
        plan: "custom",
        pageCount: 15,
        type: "initial",
      })
    );
    expect(json.data.status).toBe("paid");
  });

  it("sets the book owner cookie when checkout claim cookie matches stored SHA-256 verifier and refuses direct replay of DB value (SUX-07)", async () => {
    const { hashCheckoutClaimToken } = await import("@/lib/bookOwnership");
    const storedVerifier = hashCheckoutClaimToken("claim_token");
    const paidPayment = {
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: storedVerifier,
    };
    mocks.paymentFindUnique.mockResolvedValue(paidPayment);
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt", createdAt: new Date() });
    mocks.assertCanEditBook.mockResolvedValue(false);
    mocks.assertCanEditInterview.mockResolvedValue(false);
    mocks.interviewFindUnique.mockResolvedValue({ ownerTokenSalt: "interview_salt" });
    mocks.createBookOwnerCookie.mockReturnValue({
      name: "ehon_owner_book_paid",
      value: "owner-cookie",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 1 },
    });
    mocks.clearCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_paid",
      value: "",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 0 },
    });

    const { GET } = await import("@/app/api/checkout/verify/route");

    // Replaying the stored DB verifier directly as a cookie must fail closed.
    mocks.readCheckoutClaimCookie.mockReturnValue(storedVerifier);
    const replayResponse = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid")
    );
    expect(await replayResponse.json()).toEqual({ success: true, data: { status: "paid" } });
    expect(mocks.createBookOwnerCookie).not.toHaveBeenCalled();

    // Valid raw cookie matches the stored SHA-256 verifier.
    mocks.readCheckoutClaimCookie.mockReturnValue("claim_token");
    const response1 = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid")
    );
    const json1 = await response1.json();

    expect(json1).toEqual({ success: true, data: { status: "paid", bookId: "book_paid" } });
    expect(mocks.createBookOwnerCookie).toHaveBeenCalledWith("book_paid", "book_salt");
    expect(mocks.clearCheckoutClaimCookie).toHaveBeenCalledWith("cs_paid");
    // SUX-07: Do NOT null ownerClaimToken before the client confirms receipt.
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();

    // Simulated dropped response: client retries without ehon_owner_* but still holding ehon_checkout_claim_*.
    const response2 = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid")
    );
    expect(await response2.json()).toEqual({
      success: true,
      data: { status: "paid", bookId: "book_paid" },
    });
    expect(mocks.createBookOwnerCookie).toHaveBeenCalledTimes(2);
  });

  it("POST /api/checkout/verify immediately invalidates ownerClaimToken once the browser proves receipt of ehon_owner_*", async () => {
    const { hashCheckoutClaimToken } = await import("@/lib/bookOwnership");
    mocks.paymentFindUnique.mockResolvedValue({
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: hashCheckoutClaimToken("claim_token"),
    });
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt" });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clearCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_paid",
      value: "",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 0 },
    });

    const { POST } = await import("@/app/api/checkout/verify/route");
    const response = await POST(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid", {
        method: "POST",
        headers: { origin: "https://example.com" },
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { acknowledged: true } });
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_1", ownerClaimToken: { not: null } },
      data: { ownerClaimToken: null },
    });
    expect(mocks.clearCheckoutClaimCookie).toHaveBeenCalledWith("cs_paid");
  });

  it("POST /api/checkout/verify rejects unauthenticated and cross-origin acknowledgments without clearing token", async () => {
    const { hashCheckoutClaimToken } = await import("@/lib/bookOwnership");
    mocks.paymentFindUnique.mockResolvedValue({
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: hashCheckoutClaimToken("claim_token"),
    });
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt" });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { POST } = await import("@/app/api/checkout/verify/route");
    const crossOrigin = await POST(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid", {
        method: "POST",
        headers: { origin: "https://evil.example" },
      })
    );
    expect(crossOrigin.status).toBe(403);

    const unauth = await POST(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid", {
        method: "POST",
        headers: { origin: "https://example.com" },
      })
    );
    expect(unauth.status).toBe(404);
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("allows claiming a freshly created book even when Payment.createdAt is >6h old (UX-01 resumed 24h Stripe session)", async () => {
    const { hashCheckoutClaimToken } = await import("@/lib/bookOwnership");
    const resumedPayment = {
      ...BASE_PAYMENT,
      createdAt: new Date(Date.now() - 7 * 60 * 60 * 1000),
      status: "paid",
      bookId: "book_resumed",
      ownerClaimToken: hashCheckoutClaimToken("claim_token"),
    };
    mocks.paymentFindUnique.mockResolvedValue(resumedPayment);
    mocks.readCheckoutClaimCookie.mockReturnValue("claim_token");
    mocks.bookFindUnique.mockResolvedValue({
      ownerTokenSalt: "book_salt",
      createdAt: new Date(Date.now() - 60 * 1000),
    });
    mocks.createBookOwnerCookie.mockReturnValue({
      name: "ehon_owner_book_resumed",
      value: "owner-cookie",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 1 },
    });
    mocks.clearCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_resumed",
      value: "",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 0 },
    });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_resumed")
    );
    expect(await response.json()).toEqual({
      success: true,
      data: { status: "paid", bookId: "book_resumed" },
    });
  });

  it("rejects checkout claim and existing owner claim once book.createdAt + 6h has elapsed (SUX-07)", async () => {
    const expiredBookTime = new Date(Date.now() - (6 * 60 * 60 * 1000 + 60 * 1000));
    const paidPayment = {
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_expired",
      ownerClaimToken: "claim_token",
    };
    mocks.paymentFindUnique.mockResolvedValue(paidPayment);
    mocks.assertCanEditBook.mockResolvedValue(false);
    mocks.readCheckoutClaimCookie.mockReturnValue("claim_token");
    mocks.interviewFindUnique.mockResolvedValue({ ownerTokenSalt: "interview_salt" });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.bookFindUnique.mockResolvedValue({
      ownerTokenSalt: "book_salt",
      createdAt: expiredBookTime,
    });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_expired")
    );

    expect(await response.json()).toEqual({ success: true, data: { status: "paid" } });
    expect(mocks.createBookOwnerCookie).not.toHaveBeenCalled();
  });

  it("recovers the book owner cookie from an existing interview owner cookie", async () => {
    const paidPayment = {
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: "claim_token",
    };
    mocks.paymentFindUnique.mockResolvedValue(paidPayment);
    mocks.readCheckoutClaimCookie.mockReturnValue(null);
    mocks.interviewFindUnique.mockResolvedValue({ ownerTokenSalt: "interview_salt" });
    mocks.assertCanEditInterview.mockResolvedValue(true);
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt", createdAt: new Date() });
    mocks.createBookOwnerCookie.mockReturnValue({
      name: "ehon_owner_book_paid",
      value: "owner-cookie",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 1 },
    });
    mocks.clearCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_paid",
      value: "",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 0 },
    });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid")
    );
    const json = await response.json();

    expect(json.data).toEqual({ status: "paid", bookId: "book_paid" });
    expect(mocks.assertCanEditInterview).toHaveBeenCalledWith(
      expect.any(Request),
      paidPayment.interviewId,
      "interview_salt"
    );
    expect(mocks.createBookOwnerCookie).toHaveBeenCalledWith("book_paid", "book_salt");
    expect(mocks.clearCheckoutClaimCookie).toHaveBeenCalledWith("cs_paid");
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("recovers the book owner cookie on loopback development callbacks", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const paidPayment = {
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: "claim_token",
    };
    mocks.paymentFindUnique.mockResolvedValue(paidPayment);
    mocks.readCheckoutClaimCookie.mockReturnValue(null);
    mocks.interviewFindUnique.mockResolvedValue({ ownerTokenSalt: "interview_salt" });
    mocks.assertCanEditInterview.mockResolvedValue(false);
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt", createdAt: new Date() });
    mocks.createBookOwnerCookie.mockReturnValue({
      name: "ehon_owner_book_paid",
      value: "owner-cookie",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 1 },
    });
    mocks.clearCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_paid",
      value: "",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 0 },
    });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://127.0.0.1:3103/api/checkout/verify?session_id=cs_paid")
    );
    const json = await response.json();

    expect(json.data).toEqual({ status: "paid", bookId: "book_paid" });
    expect(mocks.createBookOwnerCookie).toHaveBeenCalledWith("book_paid", "book_salt");
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("recovers the book owner cookie on loopback development callbacks after claim token was cleared", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const paidPayment = {
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: null,
    };
    mocks.paymentFindUnique.mockResolvedValue(paidPayment);
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt", createdAt: new Date() });
    mocks.createBookOwnerCookie.mockReturnValue({
      name: "ehon_owner_book_paid",
      value: "owner-cookie",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 1 },
    });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://127.0.0.1:3103/api/checkout/verify?session_id=cs_paid")
    );
    const json = await response.json();

    expect(json.data).toEqual({ status: "paid", bookId: "book_paid" });
    expect(mocks.readCheckoutClaimCookie).not.toHaveBeenCalled();
    expect(mocks.assertCanEditInterview).not.toHaveBeenCalled();
    expect(mocks.createBookOwnerCookie).toHaveBeenCalledWith("book_paid", "book_salt");
    expect(mocks.clearCheckoutClaimCookie).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("opportunistically clears ownerClaimToken once the browser proves it persisted ehon_owner_* (SUX-07)", async () => {
    const paidPayment = {
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: "claim_token",
    };
    mocks.paymentFindUnique.mockResolvedValue(paidPayment);
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt", createdAt: new Date() });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid")
    );

    expect(await response.json()).toEqual({
      success: true,
      data: { status: "paid", bookId: "book_paid" },
    });
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_1", ownerClaimToken: { not: null } },
      data: { ownerClaimToken: null },
    });
    expect(mocks.createBookOwnerCookie).not.toHaveBeenCalled();
  });

  it("still returns bookId for an authenticated owner when opportunistic ownerClaimToken clear fails (SUX-07)", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const paidPayment = {
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: "claim_token",
    };
    mocks.paymentFindUnique.mockResolvedValue(paidPayment);
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt", createdAt: new Date() });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentUpdateMany.mockRejectedValueOnce(new Error("d1 write timeout"));

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_paid")
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: { status: "paid", bookId: "book_paid" },
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("[VERIFY] opportunistic ownerClaimToken clear failed paymentId=pay_1"),
      expect.any(Error)
    );
    warnSpy.mockRestore();
  });

  it("re-discloses bookId when the owner cookie is already present (success-page re-visit)", async () => {
    const paidPayment = {
      ...BASE_PAYMENT,
      status: "paid",
      bookId: "book_paid",
      ownerClaimToken: null, // already cleared by the first verify
    };
    mocks.paymentFindUnique.mockResolvedValue(paidPayment);
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book_salt" });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_paid")
    );
    const json = await response.json();

    expect(json).toEqual({
      success: true,
      data: { status: "paid", bookId: "book_paid" },
    });
    expect(mocks.assertCanEditBook).toHaveBeenCalledWith(
      expect.any(Request),
      "book_paid",
      "book_salt"
    );
    // Already owns it: no cookie re-issue, no one-time-token mutation.
    expect(mocks.createBookOwnerCookie).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("sends the owner of a refunded PARTIAL book to the book, not the refunded screen", async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      ...BASE_PAYMENT,
      status: "refunded",
      bookId: "book_partial",
    });
    // 1st lookup: the partial-refund branch; 2nd: buildPaidResponse's owner check.
    mocks.bookFindUnique
      .mockResolvedValueOnce({ status: "partial" })
      .mockResolvedValueOnce({ ownerTokenSalt: "book_salt" });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_partial")
    );
    const json = await response.json();

    expect(json).toEqual({
      success: true,
      data: { status: "paid", bookId: "book_partial" },
    });
  });

  it("keeps the refunded response for a refunded payment whose book is not partial", async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      ...BASE_PAYMENT,
      status: "refunded",
      bookId: "book_failed",
    });
    mocks.bookFindUnique.mockResolvedValueOnce({ status: "failed" });
    // Earlier tests leave this returning true; a refunded payment must not be reprocessed.
    mocks.shouldProcessWebhook.mockReturnValue(false);

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_refunded")
    );
    const json = await response.json();

    expect(json).toEqual({ success: true, data: { status: "refunded" } });
  });

  it("does not disclose a partial book's id to a bare session_id holder", async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      ...BASE_PAYMENT,
      status: "refunded",
      bookId: "book_partial",
    });
    mocks.bookFindUnique
      .mockResolvedValueOnce({ status: "partial" })
      .mockResolvedValueOnce({ ownerTokenSalt: "book_salt" });
    mocks.assertCanEditBook.mockResolvedValue(false);
    mocks.readCheckoutClaimCookie.mockReturnValue(null);

    const { GET } = await import("@/app/api/checkout/verify/route");
    // Not loopback: localhost callbacks are trusted as local development.
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_partial")
    );
    const json = await response.json();

    expect(json.data).toEqual({ status: "paid" });
  });

  it("payment.status stays pending on mismatch within the grace window (Webhook can still process)", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...BASE_PAYMENT });
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 9999,
      metadata: { plan: "premium", pageCount: "12", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_test",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: false, reason: "amount" });

    const { GET } = await import("@/app/api/checkout/verify/route");
    await GET(new Request("http://localhost/api/checkout/verify?session_id=cs_test"));

    // Within the grace window the status must NOT be touched at all.
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("force-resolves a stuck pending mismatch to terminal status after the grace window", async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      ...BASE_PAYMENT,
      createdAt: new Date(Date.now() - 30 * 60 * 1000),
    });
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 9999,
      metadata: { plan: "premium", pageCount: "12", type: "initial", illustrationStyle: "storybook" },
      payment_intent: "pi_test",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: false, reason: "amount" });
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { status: "error" } });
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_1", status: "pending" },
      data: { status: "paid_integrity_mismatch" },
    });
  });
});

describe("checkout verify route: stalled-generation recovery (review 2026-09-02, I-2)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.resetModules();
  });

  const PAID_WITH_BOOK = {
    ...BASE_PAYMENT,
    status: "paid",
    bookId: "clxbookabcdefghijklmn",
    ownerClaimToken: null,
  };

  it("does not let a bare session_id holder trigger a requeue", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...PAID_WITH_BOOK });
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "salt" });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_test")
    );
    const json = await response.json();

    expect(json.data).toEqual({ status: "paid" });
    expect(mocks.recoverStalledGeneration).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("lets the owner trigger the (idempotent, liveness-checked) requeue", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...PAID_WITH_BOOK });
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "salt" });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.recoverStalledGeneration.mockResolvedValue("none");

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_test")
    );
    const json = await response.json();

    expect(json.data).toEqual({ status: "paid", bookId: "clxbookabcdefghijklmn" });
    expect(mocks.recoverStalledGeneration).toHaveBeenCalledWith("clxbookabcdefghijklmn");
  });

  it("still returns the bookId when the recovery attempt throws", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ ...PAID_WITH_BOOK });
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "salt" });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.recoverStalledGeneration.mockRejectedValue(new Error("queue down"));

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("https://example.com/api/checkout/verify?session_id=cs_test")
    );

    expect(response.status).toBe(200);
    expect((await response.json()).data.bookId).toBe("clxbookabcdefghijklmn");
  });
});
