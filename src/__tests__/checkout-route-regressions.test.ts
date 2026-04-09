import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindUnique: vi.fn(),
  getStripe: vi.fn(),
  shouldProcessWebhook: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findUnique: mocks.paymentFindUnique,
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

  it("disables direct book generation without checkout", async () => {
    const { POST } = await import("@/app/api/books/route");
    const response = await POST();
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json).toEqual({
      success: false,
      error: "絵本生成は決済フローからのみ利用できます",
    });
  });
});
