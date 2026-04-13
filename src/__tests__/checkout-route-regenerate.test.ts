import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  bookFindUnique: vi.fn(),
  checkoutCreate: vi.fn(),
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
    },
  },
}));

vi.mock("@/lib/appConfig", () => ({
  getBaseUrl: mocks.getBaseUrl,
}));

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

describe("checkout route regenerate flow", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("creates a regenerate checkout session from the source book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen",
      url: "https://checkout.stripe.com/regenerate",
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
      select: { id: true, interviewId: true, status: true },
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
      customer_email: "regen@example.com",
      line_items: [{ price: "price_premium", quantity: 1 }],
      metadata: {
        interviewId: "clxinterviewabcdefghij",
        illustrationStyle: "storybook",
        plan: "premium",
        pageCount: "10",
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
        pageCount: 10,
        amountYen: 980,
        stripeSessionId: "cs_test_regen",
        status: "pending",
        sourceBookId: "clxsourcebookabcdefghijk",
      },
    });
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
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen",
      url: "https://checkout.stripe.com/regenerate",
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
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_test_regen",
      url: "https://checkout.stripe.com/regenerate",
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
    mocks.getBaseUrl.mockReturnValueOnce("https://app.example.com");
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.checkoutCreate.mockResolvedValue({
      id: "cs_prod_regen",
      url: "https://checkout.stripe.com/prod",
    });

    const { POST } = await import("@/app/api/checkout/route");
    const response = await POST(
      new Request("http://attacker.example.com/api/checkout", {
        method: "POST",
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

  it("blocks duplicate regenerate payments for the same source book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxsourcebookabcdefghijk",
      interviewId: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.paymentFindFirst.mockResolvedValue({
      id: "pay_existing",
      status: "pending",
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

    expect(response.status).toBe(400);
    expect(mocks.checkoutCreate).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "すでに再生成の決済処理中です",
    });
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
});
