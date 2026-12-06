import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindUnique: vi.fn(),
  bookFindUnique: vi.fn(),
  interviewFindUnique: vi.fn(),
  getStripe: vi.fn(),
  shouldProcessWebhook: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
  createBookOwnerCookie: vi.fn(),
  readCheckoutClaimCookie: vi.fn(),
  assertCanEditBook: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findUnique: mocks.paymentFindUnique,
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

vi.mock("@/lib/stripe", () => ({
  getStripe: mocks.getStripe,
}));

vi.mock("@/lib/checkout", () => ({
  shouldProcessWebhook: mocks.shouldProcessWebhook,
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
    createBookOwnerCookie: mocks.createBookOwnerCookie,
    readCheckoutClaimCookie: mocks.readCheckoutClaimCookie,
    assertCanEditBook: mocks.assertCanEditBook,
  };
});

describe("checkout route regressions", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("keeps polling when payment is paid but bookId is not linked yet", async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      id: "pay_123",
      status: "paid",
      bookId: null,
    });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test_123")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { status: "processing", paymentId: "pay_123" },
    });
    expect(mocks.shouldProcessWebhook).not.toHaveBeenCalled();
  });

  it("does not set the owner cookie or disclose bookId when the checkout claim cookie is missing", async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      id: "pay_123",
      interviewId: "clxinterviewvalidabcde123",
      status: "paid",
      bookId: "clxbookidvalidabcde12345",
      ownerClaimToken: "claim-token",
      sourceBookId: null,
      type: "initial",
    });
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
    });
    mocks.interviewFindUnique.mockResolvedValue({
      ownerTokenSalt: "interview_salt",
    });
    mocks.readCheckoutClaimCookie.mockReturnValue(null);
    mocks.createBookOwnerCookie.mockReturnValue({
      name: "ehon_owner_clxbookidvalidabcde12345",
      value: "signed-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
    });

    const { GET } = await import("@/app/api/checkout/verify/route");
    const response = await GET(
      new Request("http://localhost/api/checkout/verify?session_id=cs_test_123")
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    // Unauthorized caller (no matching claim cookie, no existing owner cookie):
    // must not receive the owner cookie AND must not be told the bookId (SEC:
    // session_id can leak via Referer/logs — bookId is withheld from bare holders).
    expect(json).toEqual({
      success: true,
      data: { status: "paid" },
    });
    expect(response.headers.get("set-cookie") ?? "").not.toContain("ehon_owner_");
    expect(mocks.createBookOwnerCookie).not.toHaveBeenCalled();
  });

  it("disables direct book generation without checkout", async () => {
    const { POST } = await import("@/app/api/books/route");
    const response = await POST(
      new Request("http://localhost/api/books", { method: "POST" })
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json).toEqual({
      success: false,
      error: "絵本生成は決済フローからのみ利用できます",
    });
  });
});
