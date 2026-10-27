// D3: 決済経路の locale 伝播 — webhook / verify が Stripe 署名付き
// metadata.locale を processPaymentAndGenerateBook まで運ぶことの検証。
// - metadata.locale="en" → locale: "en" が渡る
// - 欠落・不正値（unsupported）→ locale キー自体を渡さない
//   （processPaymentAndGenerateBook 側の既定値 DEFAULT_LOCALE="ja" にフォールバック）

import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  stripeSessionsRetrieve: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentUpdate: vi.fn(),
  paymentUpdateMany: vi.fn(),
  bookFindUnique: vi.fn(),
  interviewFindUnique: vi.fn(),
  shouldProcessWebhook: vi.fn(),
  assertPaymentMatchesStripeSession: vi.fn(),
  isValidPaymentType: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
  processShelfPackCheckoutSession: vi.fn(),
  processShelfPackExpiredSession: vi.fn(),
  readCheckoutClaimCookie: vi.fn(),
  createBookOwnerCookie: vi.fn(),
  clearCheckoutClaimCookie: vi.fn(),
  assertCanEditBook: vi.fn(),
  assertCanEditInterview: vi.fn(),
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    webhooks: {
      constructEvent: mocks.constructEvent,
    },
    checkout: {
      sessions: {
        retrieve: mocks.stripeSessionsRetrieve,
      },
    },
  }),
  getStripeWebhookSecret: () => "whsec_test",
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
      findFirst: vi.fn(async () => null),
    },
    interview: {
      findUnique: mocks.interviewFindUnique,
    },
  },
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

vi.mock("@/lib/shelfPack", () => ({
  processShelfPackCheckoutSession: mocks.processShelfPackCheckoutSession,
  processShelfPackExpiredSession: mocks.processShelfPackExpiredSession,
}));

vi.mock("@/lib/bookOwnership", () => ({
  readCheckoutClaimCookie: mocks.readCheckoutClaimCookie,
  createBookOwnerCookie: mocks.createBookOwnerCookie,
  clearCheckoutClaimCookie: mocks.clearCheckoutClaimCookie,
  assertCanEditBook: mocks.assertCanEditBook,
}));

vi.mock("@/lib/interviewOwnership", () => ({
  assertCanEditInterview: mocks.assertCanEditInterview,
}));

function makePayment(overrides: Record<string, unknown> = {}) {
  return {
    id: "pay_test",
    interviewId: "clxinterviewabcdefghij",
    sourceBookId: null,
    status: "pending",
    plan: "standard",
    pageCount: 6,
    amountYen: 2480,
    illustrationStyle: "watercolor",
    type: "initial",
    bookId: null,
    ownerClaimToken: null,
    createdAt: new Date(),
    ...overrides,
  };
}

function makeMetadata(overrides: Record<string, string> = {}) {
  return {
    illustrationStyle: "watercolor",
    plan: "standard",
    pageCount: "6",
    type: "initial",
    ...overrides,
  };
}

function firstProcessPaymentCallArgs(): Record<string, unknown> {
  expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledTimes(1);
  return mocks.processPaymentAndGenerateBook.mock.calls[0][0];
}

describe("stripe webhook route: locale propagation (D3)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  function setupWebhookHappyPath(metadata: Record<string, string>) {
    mocks.constructEvent.mockReturnValue({
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test",
          metadata,
          payment_intent: "pi_test",
          amount_total: 2480,
          payment_status: "paid",
        },
      },
    });
    mocks.paymentFindUnique.mockResolvedValue(makePayment());
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(true);
  }

  async function postWebhook() {
    const { POST } = await import("@/app/api/webhooks/stripe/route");
    return POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "sig_test" },
        body: JSON.stringify({ fake: true }),
      })
    );
  }

  it("forwards metadata.locale='en' to processPaymentAndGenerateBook", async () => {
    setupWebhookHappyPath(makeMetadata({ locale: "en" }));

    const response = await postWebhook();

    expect(response.status).toBe(200);
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay_test",
        interviewId: "clxinterviewabcdefghij",
        locale: "en",
      })
    );
  });

  it("falls back to ja (omits the locale key) when metadata.locale is missing", async () => {
    setupWebhookHappyPath(makeMetadata());

    const response = await postWebhook();

    expect(response.status).toBe(200);
    const args = firstProcessPaymentCallArgs();
    expect("locale" in args).toBe(false);
  });

  it("falls back to ja (omits the locale key) when metadata.locale is unsupported", async () => {
    setupWebhookHappyPath(makeMetadata({ locale: "fr" }));

    const response = await postWebhook();

    expect(response.status).toBe(200);
    const args = firstProcessPaymentCallArgs();
    expect("locale" in args).toBe(false);
  });
});

describe("checkout verify route: locale propagation in fallback generation (D3)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  function setupVerifyHappyPath(metadata: Record<string, string> | null) {
    mocks.paymentFindUnique.mockResolvedValue(makePayment());
    mocks.shouldProcessWebhook.mockReturnValue(true);
    mocks.stripeSessionsRetrieve.mockResolvedValue({
      payment_status: "paid",
      amount_total: 2480,
      metadata,
      payment_intent: "pi_test",
    });
    mocks.assertPaymentMatchesStripeSession.mockReturnValue({ ok: true });
    mocks.isValidPaymentType.mockReturnValue(true);
    mocks.processPaymentAndGenerateBook.mockResolvedValue("book_locale");
    mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "salt" });
    mocks.assertCanEditBook.mockResolvedValue(true);
  }

  async function getVerify() {
    const { GET } = await import("@/app/api/checkout/verify/route");
    return GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test")
    );
  }

  it("forwards the Stripe session metadata.locale='en' to processPaymentAndGenerateBook", async () => {
    setupVerifyHappyPath(makeMetadata({ locale: "en" }));

    const response = await getVerify();
    const json = await response.json();

    expect(json.data.status).toBe("paid");
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay_test",
        locale: "en",
      })
    );
  });

  it("falls back to ja (omits the locale key) when metadata.locale is missing", async () => {
    setupVerifyHappyPath(makeMetadata());

    await getVerify();

    const args = firstProcessPaymentCallArgs();
    expect("locale" in args).toBe(false);
  });

  it("falls back to ja (omits the locale key) when session metadata is null", async () => {
    setupVerifyHappyPath(null);

    await getVerify();

    const args = firstProcessPaymentCallArgs();
    expect("locale" in args).toBe(false);
  });
});
