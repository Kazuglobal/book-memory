import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Review 2026-09-02, A-1: the forceFailure branch must not pair an unrelated
// book with another customer's payment.

const mocks = vi.hoisted(() => ({
  paymentFindUnique: vi.fn(),
  processBookGenerationQueueJob: vi.fn(),
  markBookGenerationFailed: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { payment: { findUnique: mocks.paymentFindUnique } },
}));

vi.mock("@/lib/processPayment", () => ({
  processBookGenerationQueueJob: mocks.processBookGenerationQueueJob,
  markBookGenerationFailed: mocks.markBookGenerationFailed,
}));

function request(body: unknown) {
  return new Request("http://localhost/api/internal/book-generation", {
    method: "POST",
    headers: { Authorization: "Bearer test-secret", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const JOB = { type: "generate", paymentId: "pay_1", bookId: "book_1" };

describe("POST /api/internal/book-generation forceFailure", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.processBookGenerationQueueJob.mockRejectedValue(new Error("gemini down"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const mock of Object.values(mocks)) mock.mockReset();
    vi.resetModules();
  });

  it("fails and refunds when the payment belongs to the book", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ bookId: "book_1" });
    const { POST } = await import("@/app/api/internal/book-generation/route");

    const response = await POST(request({ job: JOB, attempts: 5, forceFailure: true }));
    expect(response.status).toBe(204);
    expect(mocks.markBookGenerationFailed).toHaveBeenCalledWith("pay_1", "book_1");
  });

  it("refuses to refund a payment that belongs to a different book", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ bookId: "book_other" });
    const { POST } = await import("@/app/api/internal/book-generation/route");

    const response = await POST(request({ job: JOB, attempts: 5, forceFailure: true }));
    expect(response.status).toBe(204);
    expect(mocks.markBookGenerationFailed).not.toHaveBeenCalled();
  });

  it("rejects requests without the secret", async () => {
    const { POST } = await import("@/app/api/internal/book-generation/route");
    const response = await POST(
      new Request("http://localhost/api/internal/book-generation", {
        method: "POST",
        body: JSON.stringify({ job: JOB }),
      })
    );
    expect(response.status).toBe(401);
  });
});
