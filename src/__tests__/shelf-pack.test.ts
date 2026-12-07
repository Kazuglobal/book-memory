import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  shelfPackFindMany: vi.fn(),
  shelfPackFindUnique: vi.fn(),
  shelfPackUpdateMany: vi.fn(),
  shelfPackCreate: vi.fn(),
  shelfFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentCreate: vi.fn(),
  paymentUpdate: vi.fn(),
  paymentUpdateMany: vi.fn(),
  interviewFindUnique: vi.fn(),
  interviewFindMany: vi.fn(),
  bookFindUnique: vi.fn(),
  bookFindFirst: vi.fn(async (): Promise<{ id: string } | null> => null),
  stripeSessionCreate: vi.fn(),
  stripeSessionExpire: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shelfPack: {
      findMany: mocks.shelfPackFindMany,
      findUnique: mocks.shelfPackFindUnique,
      updateMany: mocks.shelfPackUpdateMany,
      create: mocks.shelfPackCreate,
    },
    shelf: { findUnique: mocks.shelfFindUnique },
    payment: {
      findFirst: mocks.paymentFindFirst,
      findUnique: mocks.paymentFindUnique,
      create: mocks.paymentCreate,
      update: mocks.paymentUpdate,
      updateMany: mocks.paymentUpdateMany,
    },
    interview: {
      findUnique: mocks.interviewFindUnique,
      findMany: mocks.interviewFindMany,
    },
    book: { findUnique: mocks.bookFindUnique, findFirst: mocks.bookFindFirst },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        payment: {
          updateMany: mocks.paymentUpdateMany,
          create: mocks.paymentCreate,
        },
        shelfPack: {
          updateMany: mocks.shelfPackUpdateMany,
          findMany: mocks.shelfPackFindMany,
        },
      })
    ),
  },
}));

const SHELF_ID = "clxshelfidvalidabcde1234";
const INTERVIEW_ID = "clxinterviewvalidabcde12";
const SALT = "salt-1234";

describe("claimShelfPackSeat", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("claims a seat from the oldest paid pack with capacity", async () => {
    mocks.shelfPackFindMany.mockResolvedValue([
      { id: "pack_full", plan: "light", seatsTotal: 5, seatsUsed: 5, email: "a@example.com" },
      { id: "pack_open", plan: "standard", seatsTotal: 10, seatsUsed: 3, email: "b@example.com" },
    ]);
    mocks.shelfPackUpdateMany.mockResolvedValue({ count: 1 });

    const { claimShelfPackSeat } = await import("@/lib/shelfPack");
    const seat = await claimShelfPackSeat(SHELF_ID);

    expect(seat).toEqual({
      packId: "pack_open",
      plan: "standard",
      pageCount: 10,
      email: "b@example.com",
    });
    expect(mocks.shelfPackUpdateMany).toHaveBeenCalledWith({
      where: { id: "pack_open", status: "paid", seatsUsed: 3 },
      data: { seatsUsed: { increment: 1 } },
    });
  });

  it("returns null when no pack has seats left", async () => {
    mocks.shelfPackFindMany.mockResolvedValue([
      { id: "pack_full", plan: "light", seatsTotal: 5, seatsUsed: 5, email: "a@example.com" },
    ]);

    const { claimShelfPackSeat } = await import("@/lib/shelfPack");
    const seat = await claimShelfPackSeat(SHELF_ID);

    expect(seat).toBeNull();
    expect(mocks.shelfPackUpdateMany).not.toHaveBeenCalled();
  });

  it("retries when the optimistic claim loses a race", async () => {
    mocks.shelfPackFindMany.mockResolvedValue([
      { id: "pack_open", plan: "light", seatsTotal: 5, seatsUsed: 4, email: "a@example.com" },
    ]);
    mocks.shelfPackUpdateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 1 });

    const { claimShelfPackSeat } = await import("@/lib/shelfPack");
    const seat = await claimShelfPackSeat(SHELF_ID);

    expect(seat?.packId).toBe("pack_open");
    expect(mocks.shelfPackUpdateMany).toHaveBeenCalledTimes(2);
  });
});

describe("processShelfPackCheckoutSession", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  function stripeSession(overrides: Record<string, unknown> = {}) {
    return {
      id: "cs_pack_1",
      amount_total: 24800,
      payment_intent: "pi_1",
      metadata: {
        type: "shelf_pack",
        shelfId: SHELF_ID,
        plan: "standard",
        seats: "10",
      },
      ...overrides,
    } as never;
  }

  it("marks a matching pending pack as paid", async () => {
    mocks.shelfPackFindUnique.mockResolvedValue({
      id: "pack_1",
      shelfId: SHELF_ID,
      plan: "standard",
      seatsTotal: 10,
      amountYen: 24800,
      status: "pending",
    });
    mocks.shelfPackUpdateMany.mockResolvedValue({ count: 1 });

    const { processShelfPackCheckoutSession } = await import("@/lib/shelfPack");
    await processShelfPackCheckoutSession(stripeSession());

    expect(mocks.shelfPackUpdateMany).toHaveBeenCalledWith({
      where: { id: "pack_1", status: "pending" },
      data: { status: "paid", stripePaymentIntent: "pi_1" },
    });
  });

  it("skips packs that are already processed", async () => {
    mocks.shelfPackFindUnique.mockResolvedValue({
      id: "pack_1",
      status: "paid",
    });

    const { processShelfPackCheckoutSession } = await import("@/lib/shelfPack");
    await processShelfPackCheckoutSession(stripeSession());

    expect(mocks.shelfPackUpdateMany).not.toHaveBeenCalled();
  });

  it("alerts on an orphaned paid session whose pack row is gone", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // The pack row was swept (its shelf was deleted) but the paid webhook lands late.
    mocks.shelfPackFindUnique.mockResolvedValue(null);

    const { processShelfPackCheckoutSession } = await import("@/lib/shelfPack");
    await processShelfPackCheckoutSession(
      stripeSession({ payment_status: "paid" })
    );

    expect(mocks.shelfPackUpdateMany).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][shelf_pack_orphaned_charge]")
    );
    errorSpy.mockRestore();
  });

  it("marks the pack failed on an amount mismatch", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.shelfPackFindUnique.mockResolvedValue({
      id: "pack_1",
      shelfId: SHELF_ID,
      plan: "standard",
      seatsTotal: 10,
      amountYen: 24800,
      status: "pending",
    });
    mocks.shelfPackUpdateMany.mockResolvedValue({ count: 1 });

    const { processShelfPackCheckoutSession } = await import("@/lib/shelfPack");
    await processShelfPackCheckoutSession(stripeSession({ amount_total: 100 }));

    expect(mocks.shelfPackUpdateMany).toHaveBeenCalledWith({
      where: { id: "pack_1", status: "pending" },
      data: { status: "failed" },
    });
    errorSpy.mockRestore();
  });
});

describe("processShelfPackExpiredSession", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("marks only the matching pending pack failed", async () => {
    const { processShelfPackExpiredSession } = await import("@/lib/shelfPack");

    await processShelfPackExpiredSession({
      id: "cs_expired",
      payment_status: "unpaid",
    } as never);

    expect(mocks.shelfPackUpdateMany).toHaveBeenCalledWith({
      where: { stripeSessionId: "cs_expired", status: "pending" },
      data: { status: "failed" },
    });
  });
});

describe("POST /api/shelves/[shelfId]/pack", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  async function ownerCookieHeader(): Promise<string> {
    const { createShelfOwnerCookie } = await import("@/lib/shelfOwnership");
    const cookie = createShelfOwnerCookie(SHELF_ID, SALT);
    return `${cookie.name}=${cookie.value}`;
  }

  async function startPackCheckout(session: Record<string, unknown> = {}, taxMode = "manual") {
    // same-origin チェックとの整合のため、リクエストのオリジンに合わせる
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://localhost");
    vi.stubEnv("STRIPE_TAX_MODE", taxMode);
    mocks.shelfFindUnique.mockResolvedValue({
      id: SHELF_ID,
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      ownerTokenSalt: SALT,
    });
    mocks.stripeSessionCreate.mockResolvedValue({
      id: "cs_pack_1",
      url: "https://checkout.stripe.com/pack",
      amount_total: 9800,
      currency: "jpy",
      ...session,
    });
    mocks.stripeSessionExpire.mockResolvedValue(undefined);
    mocks.shelfPackCreate.mockResolvedValue({ id: "pack_1" });

    vi.doMock("@/lib/stripe", () => ({
      getStripe: () => ({
        checkout: { sessions: { create: mocks.stripeSessionCreate, expire: mocks.stripeSessionExpire } },
      }),
      getStripePrices: () => ({
        light: "price_light",
        standard: "price_standard",
        premium: "price_premium",
      }),
    }));

    const { POST } = await import("@/app/api/shelves/[shelfId]/pack/route");
    return POST(
      new Request(`http://localhost/api/shelves/${SHELF_ID}/pack`, {
        method: "POST",
        headers: {
          cookie: await ownerCookieHeader(),
          origin: "http://localhost",
        },
        body: JSON.stringify({ plan: "standard", seats: 10, email: "kanji@example.com" }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
  }

  it("creates a pending pack and returns the checkout URL for the owner", async () => {
    const response = await startPackCheckout();
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data.checkoutUrl).toBe("https://checkout.stripe.com/pack");
    expect(mocks.stripeSessionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: "price_standard", quantity: 10 }],
        metadata: {
          type: "shelf_pack",
          shelfId: SHELF_ID,
          plan: "standard",
          seats: "10",
        },
      })
    );
    expect(mocks.shelfPackCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        shelfId: SHELF_ID,
        plan: "standard",
        seatsTotal: 10,
        amountYen: 9800,
        stripeSessionId: "cs_pack_1",
        status: "pending",
      }),
    });
  });

  it.each([
    { session: { amount_total: 24800 }, taxMode: "manual" },
    { session: { currency: "usd" }, taxMode: "manual" },
    { session: { line_items: { data: [{ price: { tax_behavior: "exclusive" } }] } }, taxMode: "automatic" },
  ])("does not expose a pack session with an invalid price ($session)", async ({ session, taxMode }) => {
    const response = await startPackCheckout(session, taxMode);

    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty("data.checkoutUrl");
    expect(mocks.stripeSessionExpire).toHaveBeenCalledWith("cs_pack_1");
    expect(mocks.shelfPackCreate).not.toHaveBeenCalled();
  });

  it("hides the pack purchase from non-owners", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: SHELF_ID,
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      ownerTokenSalt: SALT,
    });

    const { POST } = await import("@/app/api/shelves/[shelfId]/pack/route");
    const response = await POST(
      new Request(`http://localhost/api/shelves/${SHELF_ID}/pack`, {
        method: "POST",
        body: JSON.stringify({ plan: "standard", seats: 10, email: "x@example.com" }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );

    expect(response.status).toBe(404);
    expect(mocks.shelfPackCreate).not.toHaveBeenCalled();
  });

  it("rejects invalid seat counts", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: SHELF_ID,
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      ownerTokenSalt: SALT,
    });

    const { POST } = await import("@/app/api/shelves/[shelfId]/pack/route");
    const response = await POST(
      new Request(`http://localhost/api/shelves/${SHELF_ID}/pack`, {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ plan: "standard", seats: 1, email: "x@example.com" }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );

    expect(response.status).toBe(400);
    expect(mocks.shelfPackCreate).not.toHaveBeenCalled();
  });
});

describe("POST /api/shelf-packs/redeem", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  async function interviewOwnerCookieHeader(): Promise<string> {
    const { createInterviewOwnerCookie } = await import("@/lib/interviewOwnership");
    const cookie = createInterviewOwnerCookie(INTERVIEW_ID, SALT);
    return `${cookie.name}=${cookie.value}`;
  }

  // The route asks payment.findFirst twice: for the newest first purchase, and
  // for a seat payment of this interview (where.shelfPackId set).
  function givenNewestPayment(payment: Record<string, unknown> | null) {
    mocks.paymentFindFirst.mockImplementation(async (args: { where?: { shelfPackId?: unknown } }) =>
      args?.where?.shelfPackId ? null : payment
    );
  }

  function mockRedeemHappyPath() {
    mocks.interviewFindUnique.mockResolvedValue({
      id: INTERVIEW_ID,
      status: "completed",
      shelfId: SHELF_ID,
      ownerTokenSalt: SALT,
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.interviewFindMany.mockResolvedValue([]);
    mocks.shelfPackFindMany.mockResolvedValue([
      { id: "pack_1", plan: "standard", seatsTotal: 10, seatsUsed: 3, email: "kanji@example.com" },
    ]);
    mocks.shelfPackUpdateMany.mockResolvedValue({ count: 1 });
    mocks.paymentCreate.mockResolvedValue({ id: "payment_1" });
    mocks.processPaymentAndGenerateBook.mockResolvedValue("book_1");
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book-salt" });

    vi.doMock("@/lib/processPayment", () => ({
      processPaymentAndGenerateBook: mocks.processPaymentAndGenerateBook,
    }));
  }

  it("sends the reader to their partial book instead of consuming another seat", async () => {
    mockRedeemHappyPath();
    mocks.bookFindFirst.mockResolvedValueOnce({ id: "book_partial" });

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: { cookie: await interviewOwnerCookieHeader() },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data.bookId).toBe("book_partial");
    // The same "live book" rule as the style/plan steps (funnelGate): a
    // refunded partial book counts, a failed one does not.
    expect(mocks.bookFindFirst).toHaveBeenCalledWith({
      where: {
        interviewId: INTERVIEW_ID,
        isLatest: true,
        status: { in: ["generating", "completed", "partial"] },
      },
      orderBy: { createdAt: "desc" },
    });
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("consumes a seat and starts generation with a zero-amount payment", async () => {
    mockRedeemHappyPath();

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: { cookie: await interviewOwnerCookieHeader() },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data.bookId).toBe("book_1");
    expect(mocks.paymentCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        interviewId: INTERVIEW_ID,
        amountYen: 0,
        plan: "standard",
        pageCount: 10,
        shelfPackId: "pack_1",
        status: "pending",
        stripeSessionId: expect.stringMatching(/^shelfpack_/),
      }),
    });
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({ paymentId: "payment_1", pageCount: 10 })
    );
    // ja (default) keeps the historical 8-property call shape — no locale key.
    expect(mocks.processPaymentAndGenerateBook.mock.calls[0][0]).not.toHaveProperty(
      "locale"
    );
    expect(response.headers.get("set-cookie")).toContain("ehon_owner_book_1=");
  });

  it("uses the seat after expiring a Stripe checkout the reader abandoned (UX-01)", async () => {
    mockRedeemHappyPath();
    givenNewestPayment({
      id: "pay_stripe",
      status: "pending",
      bookId: null,
      stripeSessionId: "cs_test_abandoned",
      shelfPackId: null,
      ownerClaimToken: "claim-token",
      email: "reader@example.com",
      type: "initial",
      illustrationStyle: "watercolor",
      plan: "standard",
      pageCount: 6,
      amountYen: 2480,
      sourceBookId: null,
    });
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    const retrieve = vi.fn().mockResolvedValue({
      id: "cs_test_abandoned",
      status: "open",
      payment_status: "unpaid",
      url: "https://checkout.stripe.com/c/abandoned",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    const expire = vi.fn().mockResolvedValue({ id: "cs_test_abandoned", status: "expired" });
    vi.doMock("@/lib/stripe", () => ({
      getStripe: () => ({ checkout: { sessions: { retrieve, expire } } }),
    }));

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: { cookie: await interviewOwnerCookieHeader() },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    // The abandoned session can no longer be paid on top of the prepaid seat.
    expect(expire).toHaveBeenCalledWith("cs_test_abandoned");
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_stripe", status: "pending" },
      data: { status: "failed" },
    });
    expect(json.data.bookId).toBe("book_1");
  });

  // Adversarial review (2026-10-27): the open Stripe checkout used to be
  // expired before anything checked that a seat could actually be used.
  describe("leaves the reader's open Stripe checkout alone when the seat cannot be used", () => {
    function givenOpenStripeCheckout() {
      mockRedeemHappyPath();
      givenNewestPayment({
        id: "pay_stripe",
        status: "pending",
        bookId: null,
        stripeSessionId: "cs_test_open",
        shelfPackId: null,
        ownerClaimToken: "claim-token",
        email: "reader@example.com",
        type: "initial",
        illustrationStyle: "watercolor",
        plan: "standard",
        pageCount: 6,
        amountYen: 2480,
        sourceBookId: null,
      });
      const retrieve = vi.fn().mockResolvedValue({
        id: "cs_test_open",
        status: "open",
        payment_status: "unpaid",
        url: "https://checkout.stripe.com/c/open",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      });
      const expire = vi.fn().mockResolvedValue({ id: "cs_test_open", status: "expired" });
      vi.doMock("@/lib/stripe", () => ({
        getStripe: () => ({ checkout: { sessions: { retrieve, expire } } }),
      }));
      return { retrieve, expire };
    }

    async function redeem() {
      const { POST } = await import("@/app/api/shelf-packs/redeem/route");
      return POST(
        new Request("http://localhost/api/shelf-packs/redeem", {
          method: "POST",
          headers: { cookie: await interviewOwnerCookieHeader() },
          body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
        })
      );
    }

    it("when no seat is left", async () => {
      const stripe = givenOpenStripeCheckout();
      mocks.shelfPackFindMany.mockResolvedValue([]);

      const response = await redeem();

      expect(response.status).toBe(409);
      expect(stripe.expire).not.toHaveBeenCalled();
      expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
    });

    // Second review (2026-10-27): a reader who already paid by card (the
    // webhook not yet processed) was told "no seats left" etc. instead.
    it("and sends a reader whose card payment already went through to the success page first", async () => {
      const stripe = givenOpenStripeCheckout();
      stripe.retrieve.mockResolvedValue({
        id: "cs_test_open",
        status: "complete",
        payment_status: "paid",
        url: null,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      });
      mocks.shelfPackFindMany.mockResolvedValue([]);

      const response = await redeem();
      const json = await response.json();

      expect(json).toEqual({ success: true, data: { verifySessionId: "cs_test_open" } });
      expect(stripe.expire).not.toHaveBeenCalled();
      expect(mocks.paymentCreate).not.toHaveBeenCalled();
    });

    it("explains a lost race for the last seat once the reader's checkout was already closed", async () => {
      const stripe = givenOpenStripeCheckout();
      mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
      // A seat looks free, but another participant takes it first.
      mocks.shelfPackUpdateMany.mockResolvedValue({ count: 0 });

      const response = await redeem();
      const json = await response.json();

      expect(stripe.expire).toHaveBeenCalledWith("cs_test_open");
      expect(response.status).toBe(409);
      expect(json.error).toBe(
        "直前に枠がうまり、まとめ払いを使えませんでした。開いていたお支払い画面は閉じたので、もう一度プランを選んでお支払いください。"
      );
    });

    it("when this participant already used a seat on the shelf", async () => {
      const stripe = givenOpenStripeCheckout();
      // The browser owns another interview on this shelf that consumed a seat.
      const { createInterviewOwnerCookie } = await import("@/lib/interviewOwnership");
      const other = createInterviewOwnerCookie("clxotherinterviewabcde12", "salt-other");
      mocks.interviewFindMany.mockResolvedValue([
        { id: "clxotherinterviewabcde12", ownerTokenSalt: "salt-other" },
      ]);

      const { POST } = await import("@/app/api/shelf-packs/redeem/route");
      const response = await POST(
        new Request("http://localhost/api/shelf-packs/redeem", {
          method: "POST",
          headers: {
            cookie: `${await interviewOwnerCookieHeader()}; ${other.name}=${other.value}`,
          },
          body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
        })
      );

      expect(response.status).toBe(409);
      expect(stripe.expire).not.toHaveBeenCalled();
      expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
    });
  });

  // Security review (2026-10-27): only the newest first purchase was examined,
  // so "use a seat → delete the book → open and abandon a card checkout" let
  // the same interview take a second prepaid seat.
  it("never hands this interview a second seat, even when a later card checkout is the newest payment", async () => {
    mockRedeemHappyPath();
    const abandonedCard = {
      id: "pay_card",
      status: "pending",
      bookId: null,
      stripeSessionId: "cs_test_card",
      shelfPackId: null,
      ownerClaimToken: "claim-card",
      email: "reader@example.com",
      type: "initial",
      illustrationStyle: "watercolor",
      plan: "standard",
      pageCount: 6,
      amountYen: 2480,
      sourceBookId: null,
    };
    mocks.paymentFindFirst.mockImplementation(async (args: { where: { shelfPackId?: unknown } }) =>
      args.where.shelfPackId ? { status: "paid" } : abandonedCard
    );
    const retrieve = vi.fn().mockResolvedValue({
      id: "cs_test_card",
      status: "open",
      payment_status: "unpaid",
      url: "https://checkout.stripe.com/c/card",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    const expire = vi.fn();
    vi.doMock("@/lib/stripe", () => ({
      getStripe: () => ({ checkout: { sessions: { retrieve, expire } } }),
    }));

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: { cookie: await interviewOwnerCookieHeader() },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.error).toContain("すでに1冊分のまとめ払い枠をご利用済みです");
    expect(expire).not.toHaveBeenCalled();
    expect(mocks.shelfPackUpdateMany).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("tells a reader whose seat-funded book was deleted that the seat is already used", async () => {
    mockRedeemHappyPath();
    mocks.paymentFindFirst.mockResolvedValue({
      id: "pay_seat",
      status: "paid",
      bookId: null,
      stripeSessionId: "shelfpack_used",
      shelfPackId: "pack_1",
      ownerClaimToken: null,
      email: "kanji@example.com",
      type: "initial",
      illustrationStyle: "watercolor",
      plan: "standard",
      pageCount: 6,
      amountYen: 0,
      sourceBookId: null,
    });
    vi.doMock("@/lib/stripe", () => ({
      getStripe: () => ({ checkout: { sessions: { retrieve: vi.fn(), expire: vi.fn() } } }),
    }));

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: { cookie: await interviewOwnerCookieHeader() },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.error).toContain("すでに1冊分のまとめ払い枠をご利用済みです");
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("generates in the requester's locale when redeeming a seat", async () => {
    // Redeem is the one production payment path with no Stripe session, so
    // purchase-time == request-time and the request locale drives generation.
    mockRedeemHappyPath();

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: {
          cookie: await interviewOwnerCookieHeader(),
          "x-locale": "en",
        },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({ paymentId: "payment_1", locale: "en" })
    );
  });

  it("returns 409 when no seats are available", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: INTERVIEW_ID,
      status: "completed",
      shelfId: SHELF_ID,
      ownerTokenSalt: SALT,
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.shelfPackFindMany.mockResolvedValue([]);

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: { cookie: await interviewOwnerCookieHeader() },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );

    expect(response.status).toBe(409);
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("rolls back the seat claim when the payment row loses the unique-index race", async () => {
    mockRedeemHappyPath();
    mocks.paymentCreate.mockRejectedValue(
      Object.assign(new Error("unique"), { code: "P2002" })
    );

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: { cookie: await interviewOwnerCookieHeader() },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );

    expect(response.status).toBe(409);
    expect(mocks.paymentCreate).toHaveBeenCalled();
    // S-L7: claim + create share one $transaction, so a P2002 rolls the whole
    // thing back — the seat returns via rollback, not an explicit decrement.
    expect(mocks.shelfPackUpdateMany).not.toHaveBeenCalledWith({
      where: { id: "pack_1", seatsUsed: { gt: 0 } },
      data: { seatsUsed: { decrement: 1 } },
    });
  });

  it("hides interviews from non-owners", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: INTERVIEW_ID,
      status: "completed",
      shelfId: SHELF_ID,
      ownerTokenSalt: SALT,
    });

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );

    expect(response.status).toBe(404);
  });

  it("rejects a participant who already consumed a seat in the same shelf (S-M1)", async () => {
    const OTHER_INTERVIEW_ID = "clxotherinterviewabcde12";
    mocks.interviewFindUnique.mockResolvedValue({
      id: INTERVIEW_ID,
      status: "completed",
      shelfId: SHELF_ID,
      ownerTokenSalt: SALT,
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    // The browser already owns another interview in this shelf that consumed a seat.
    mocks.interviewFindMany.mockResolvedValue([
      { id: OTHER_INTERVIEW_ID, ownerTokenSalt: SALT },
    ]);

    const { createInterviewOwnerCookie } = await import("@/lib/interviewOwnership");
    const currentCookie = createInterviewOwnerCookie(INTERVIEW_ID, SALT);
    const otherCookie = createInterviewOwnerCookie(OTHER_INTERVIEW_ID, SALT);

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: {
          cookie: `${currentCookie.name}=${currentCookie.value}; ${otherCookie.name}=${otherCookie.value}`,
        },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );

    expect(response.status).toBe(409);
    // No seat claimed, no payment created — the cap short-circuits before both.
    expect(mocks.shelfPackUpdateMany).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("allows redemption when the browser's other interviews belong to a different shelf", async () => {
    mockRedeemHappyPath();
    // findMany is scoped to shelfId, so an unrelated-shelf interview is not returned.
    mocks.interviewFindMany.mockResolvedValue([]);

    const { createInterviewOwnerCookie } = await import("@/lib/interviewOwnership");
    const currentCookie = createInterviewOwnerCookie(INTERVIEW_ID, SALT);
    const otherCookie = createInterviewOwnerCookie("clxunrelatedinterview123", SALT);

    const { POST } = await import("@/app/api/shelf-packs/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/shelf-packs/redeem", {
        method: "POST",
        headers: {
          cookie: `${currentCookie.name}=${currentCookie.value}; ${otherCookie.name}=${otherCookie.value}`,
        },
        body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data.bookId).toBe("book_1");
  });
});

describe("handleGenerationFailure with shelf-pack payments", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns the seat instead of refunding via Stripe", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.paymentFindUnique.mockResolvedValue({
      stripePaymentIntent: null,
      amountYen: 0,
      shelfPackId: "pack_1",
    });
    mocks.shelfPackUpdateMany.mockResolvedValue({ count: 1 });
    mocks.paymentUpdate.mockResolvedValue({});

    const { handleGenerationFailure } = await import("@/lib/refund");
    await handleGenerationFailure("payment_1");

    expect(mocks.shelfPackUpdateMany).toHaveBeenCalledWith({
      where: { id: "pack_1", seatsUsed: { gt: 0 } },
      data: { seatsUsed: { decrement: 1 } },
    });
    // 監査P-3: refunded 化はトランザクション内の原子的 claim(updateMany)で行う
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "payment_1", status: "paid_generation_failed" },
      data: { status: "refunded", refundReviewStatus: "resolved" },
    });
    errorSpy.mockRestore();
  });
});
