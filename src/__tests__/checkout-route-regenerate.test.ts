import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentCreate: vi.fn(),
  paymentUpdateMany: vi.fn(),
  bookFindUnique: vi.fn(),
  bookFindFirst: vi.fn(async (): Promise<{ id: string } | null> => null),
  checkoutCreate: vi.fn(),
  checkoutRetrieve: vi.fn(),
  checkoutExpire: vi.fn(),
  assertCanEditBook: vi.fn(),
  createCheckoutClaimToken: vi.fn(),
  createCheckoutClaimCookie: vi.fn(),
  // Default: simulates development (no NEXT_PUBLIC_BASE_URL configured).
  // Use mockReturnValueOnce to override for production-URL tests.
  getBaseUrl: vi.fn((requestUrl?: string) => {
    if (requestUrl) {
      const url = new URL(requestUrl);
      if (url.hostname === "localhost") url.hostname = "127.0.0.1";
      return url.origin;
    }
    return "http://localhost:3000";
  }),
  getStripeTaxMode: vi.fn(() => "manual"),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: {
      findUnique: mocks.interviewFindUnique,
    },
    payment: {
      findFirst: mocks.paymentFindFirst,
      findUnique: mocks.paymentFindUnique,
      create: mocks.paymentCreate,
      updateMany: mocks.paymentUpdateMany,
    },
    book: {
      findUnique: mocks.bookFindUnique,
      findFirst: mocks.bookFindFirst,
    },
  },
}));

vi.mock("@/lib/appConfig", () => ({
  getBaseUrl: mocks.getBaseUrl,
  getStripeTaxMode: mocks.getStripeTaxMode,
}));

vi.mock("@/lib/bookOwnership", async () => {
  const actual = await vi.importActual<typeof import("@/lib/bookOwnership")>(
    "@/lib/bookOwnership"
  );
  return {
    assertCanEditBook: mocks.assertCanEditBook,
    hashCheckoutClaimToken: actual.hashCheckoutClaimToken,
    createCheckoutClaimToken: mocks.createCheckoutClaimToken,
    createCheckoutClaimCookie: mocks.createCheckoutClaimCookie,
  };
});

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        create: mocks.checkoutCreate,
        retrieve: mocks.checkoutRetrieve,
        expire: mocks.checkoutExpire,
      },
    },
  }),
  getStripePrices: () => ({
    light: "price_light",
    standard: "price_standard",
    premium: "price_premium",
  }),
}));

describe("checkout route regenerate flow", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("creates a regenerate checkout session from the source book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen",
      url: "https://checkout.stripe.com/regenerate",
      amount_total: 1480,
      currency: "jpy",
    });
    mocks.createCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_test_regen",
      value: "claim-token",
      options: { httpOnly: true, sameSite: "lax", path: "/" },
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.bookFindUnique).toHaveBeenCalledWith({
      where: { id: "clxsourcebookabcdefghijk" },
      select: { id: true, interviewId: true, status: true, isLatest: true, ownerTokenSalt: true },
    });
    expect(mocks.paymentFindFirst).toHaveBeenCalledWith({
      where: {
        sourceBookId: "clxsourcebookabcdefghijk",
        type: "regenerate",
        status: { in: ["pending", "paid"] },
      },
    });
    expect(mocks.checkoutCreate).toHaveBeenCalledWith({
      mode: "payment",
      currency: "jpy",
      adaptive_pricing: { enabled: false },
      customer_email: "regen@example.com",
      line_items: [{ price: "price_premium", quantity: 1 }],
      metadata: {
        interviewId: "clxinterviewabcdefghij",
        illustrationStyle: "storybook",
        plan: "premium",
        pageCount: "16",
        type: "regenerate",
        bookId: "clxsourcebookabcdefghijk",
      },
      success_url:
        "http://127.0.0.1:3000/checkout/success?session_id={CHECKOUT_SESSION_ID}&regen=true",
      cancel_url: "http://127.0.0.1:3000/book/clxsourcebookabcdefghijk",
    });
    expect(mocks.paymentCreate).toHaveBeenCalledWith({
      data: {
        interviewId: "clxinterviewabcdefghij",
        email: "regen@example.com",
        type: "regenerate",
        illustrationStyle: "storybook",
        plan: "premium",
        pageCount: 16,
        amountYen: 1480,
        stripeSessionId: "cs_test_regen",
        ownerClaimToken: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
        status: "pending",
        sourceBookId: "clxsourcebookabcdefghijk",
      },
    });
    expect(response.headers.get("set-cookie")).toContain(
      "ehon_checkout_claim_cs_test_regen=claim-token"
    );
    expect(json).toEqual({
      success: true,
      data: { checkoutUrl: "https://checkout.stripe.com/regenerate" },
    });
  });

  it("uses request origin as base URL when NEXT_PUBLIC_BASE_URL is not configured (development)", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen",
      url: "https://checkout.stripe.com/regenerate",
      amount_total: 1480,
      currency: "jpy",
    });
    mocks.createCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_test_regen",
      value: "claim-token",
      options: { httpOnly: true, sameSite: "lax", path: "/" },
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        success_url:
          "http://127.0.0.1:3000/checkout/success?session_id={CHECKOUT_SESSION_ID}&regen=true",
        cancel_url: "http://127.0.0.1:3000/book/clxsourcebookabcdefghijk",
      })
    );
  });

  it("normalizes localhost redirect URLs to 127.0.0.1 in development", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen",
      url: "https://checkout.stripe.com/regenerate",
      amount_total: 1480,
      currency: "jpy",
    });
    mocks.createCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_test_regen",
      value: "claim-token",
      options: { httpOnly: true, sameSite: "lax", path: "/" },
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        success_url:
          "http://127.0.0.1:3000/checkout/success?session_id={CHECKOUT_SESSION_ID}&regen=true",
        cancel_url: "http://127.0.0.1:3000/book/clxsourcebookabcdefghijk",
      })
    );
  });

  it("uses NEXT_PUBLIC_BASE_URL ignoring request origin when configured (production)", async () => {
    // Simulate production: NEXT_PUBLIC_BASE_URL is set, so getBaseUrl returns it
    // regardless of the incoming request host.
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://app.example.com");
    mocks.getBaseUrl.mockReturnValueOnce("https://app.example.com");
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_prod_regen",
      url: "https://checkout.stripe.com/prod",
      amount_total: 1480,
      currency: "jpy",
    });
    mocks.createCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_prod_regen",
      value: "claim-token",
      options: { httpOnly: true, sameSite: "lax", path: "/" },
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://attacker.example.com/api/checkout", {
        method: "POST",
        headers: { origin: "https://app.example.com" },
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "test@example.com",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.checkoutCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        success_url:
          "https://app.example.com/checkout/success?session_id={CHECKOUT_SESSION_ID}&regen=true",
        cancel_url: "https://app.example.com/book/clxsourcebookabcdefghijk",
      })
    );
  });

  const pendingRegenerate = {
    id: "pay_existing",
    status: "pending",
    bookId: null,
    stripeSessionId: "cs_test_regen_old",
    shelfPackId: null,
    ownerClaimToken: "claim-old",
    email: "regen@example.com",
    type: "regenerate",
    illustrationStyle: "storybook",
    plan: "premium",
    pageCount: 12,
    amountYen: 3980,
    sourceBookId: "clxsourcebookabcdefghijk",
  };

  it("keeps blocking a duplicate regenerate while the earlier Stripe payment is still being processed", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(pendingRegenerate);
    // Completed but unpaid: an asynchronous payment method is still in flight.
    mocks.checkoutRetrieve.mockResolvedValue({
      id: "cs_test_regen_old",
      status: "complete",
      payment_status: "unpaid",
      url: null,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "すでに再生成の決済処理中です",
    });
    error.mockRestore();
  });

  it("lets the owner retry a regenerate abandoned on Stripe (UX-01)", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(pendingRegenerate);
    mocks.checkoutRetrieve.mockResolvedValue({
      id: "cs_test_regen_old",
      status: "expired",
      payment_status: "unpaid",
      url: null,
      expires_at: Math.floor(Date.now() / 1000) - 60,
    });
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen_new",
      url: "https://checkout.stripe.com/regenerate-new",
      amount_total: 1480,
      currency: "jpy",
    });
    mocks.createCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_test_regen_new",
      value: "claim-token",
      options: { httpOnly: true, sameSite: "lax", path: "/" },
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { checkoutUrl: "https://checkout.stripe.com/regenerate-new" },
    });
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_existing", status: "pending" },
      data: { status: "failed" },
    });
    expect(mocks.checkoutCreate).toHaveBeenCalledTimes(1);
  });

  // Second review (2026-10-27): the screens only offer regeneration on the
  // latest finished book, but the API sold it for any owned book — a purchase
  // that the regeneration guard always fails and refunds.
  // Third review (2026-10-27): an old tab of the previous version used to get
  // the new version's bookId (the card then links to it); keep that.
  it("sends a regeneration request from an older version to the latest book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      ownerTokenSalt: "salt_123",
      isLatest: false,
      status: "completed",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.bookFindFirst.mockResolvedValueOnce({ id: "clxnewversionabcdefghij" });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );

    expect(await response.json()).toEqual({ success: true, data: { bookId: "clxnewversionabcdefghij" } });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
  });

  // Third review: a card regeneration that ended partial keeps its payment
  // "paid" while the refund is reviewed; it must not lock the book forever.
  it("lets the owner regenerate again after a regeneration that ended partial", async () => {
    mocks.bookFindUnique
      .mockResolvedValueOnce({
        id: "clxsourcebookabcdefghijk",
        interviewId: "clxinterviewabcdefghij",
        ownerTokenSalt: "salt_123",
        isLatest: true,
        status: "completed",
      })
      .mockResolvedValueOnce({ isLatest: false, status: "partial" });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue({
      id: "pay_regen_partial",
      status: "paid",
      bookId: "clxpartialregenabcdefghi",
      stripeSessionId: "cs_test_regen_partial",
      shelfPackId: null,
      ownerClaimToken: "claim",
      email: "regen@example.com",
      type: "regenerate",
      illustrationStyle: "storybook",
      plan: "premium",
      pageCount: 12,
      amountYen: 3980,
      sourceBookId: "clxsourcebookabcdefghijk",
    });
    mocks.createCheckoutClaimToken.mockReturnValue("claim-token");
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen_2",
      url: "https://checkout.stripe.com/regen2",
      amount_total: 1480,
      currency: "jpy",
    });
    mocks.createCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_claim_cs_test_regen_2",
      value: "claim-token",
      options: { httpOnly: true, sameSite: "lax", path: "/" },
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );

    expect((await response.json()).data).toEqual({ checkoutUrl: "https://checkout.stripe.com/regen2" });
    expect(mocks.checkoutCreate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an older version with no live latest book", { isLatest: false, status: "completed" }],
    ["a book that failed", { isLatest: true, status: "failed" }],
    ["a book still being made", { isLatest: true, status: "generating" }],
  ])("refuses to sell a regeneration of %s", async (_label, state) => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      ownerTokenSalt: "salt_123",
      ...state,
    });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toBe("この絵本は作り直しの対象ではありません。最新の絵本のページから作り直してください。");
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    expect(mocks.paymentFindFirst).not.toHaveBeenCalled();
  });

  it("rejects regenerate when the source book does not exist", async () => {
    mocks.bookFindUnique.mockResolvedValue(null);

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(mocks.paymentFindFirst).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "再生成元の絵本が見つかりません",
    });
  });

  it("conceals regenerate checkout when the requester does not own the source book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "storybook",
          plan: "premium",
          email: "regen@example.com",
        }),
        headers: {
          cookie: "ehon_owner_clxsourcebookabcdefghijk=invalid",
        },
      })
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });
});

describe("checkout route - regenerate custom plan", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("creates checkout with price_data for custom regenerate (20 pages)", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
      isLatest: true,
      ownerTokenSalt: "salt",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_custom_regen",
      url: "https://checkout.stripe.com/custom_regen",
      amount_total: 1800,
      currency: "jpy",
    });
    mocks.paymentCreate.mockResolvedValue({ id: "pay_custom_regen" });
    mocks.createCheckoutClaimToken.mockReturnValue("claim_token");
    mocks.createCheckoutClaimCookie.mockReturnValue({
      name: "ehon_checkout_cs_custom_regen",
      value: "claim_token",
      options: {},
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "regenerate",
          bookId: "clxsourcebookabcdefghijk",
          illustrationStyle: "watercolor",
          plan: "custom",
          customPageCount: 20,
          email: "regen@example.com",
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
          type: "regenerate",
        }),
      })
    );
  });
});
