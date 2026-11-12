import { afterEach, describe, expect, it, vi } from "vitest";

// SUX-02: someone who opened the emailed recovery link while over the rate
// limit saw raw JSON instead of a page, and pressing "restore" in that state
// claimed the (still valid) link was invalid or expired.

const mocks = vi.hoisted(() => ({
  checkBookRecoveryRateLimit: vi.fn(),
  paymentFindMany: vi.fn(),
  recoveryTokenUpdateMany: vi.fn(),
}));

vi.mock("@/lib/rateLimit", () => ({
  checkBookRecoveryRateLimit: mocks.checkBookRecoveryRateLimit,
  getClientKey: () => "test-client",
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: { findMany: mocks.paymentFindMany },
    recoveryToken: { updateMany: mocks.recoveryTokenUpdateMany },
  },
}));

vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(),
  isEmailConfigured: () => true,
}));

describe("recovery link while rate limited", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("sends the reader to the recovery page instead of showing JSON", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://localhost:3000");
    mocks.checkBookRecoveryRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });
    const { createRecoveryToken } = await import("@/lib/bookRecovery");
    const token = createRecoveryToken("user@example.com");

    const { GET } = await import("@/app/api/books/recover/route");
    const response = await GET(
      new Request(`http://localhost:3000/api/books/recover?token=${encodeURIComponent(token)}`)
    );

    expect([302, 303, 307]).toContain(response.status);
    expect(response.headers.get("location")).toBe("http://localhost:3000/recover?error=busy");
    expect(response.headers.get("retry-after")).toBe("120");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.paymentFindMany).not.toHaveBeenCalled();
  });

  it("does not call a valid link invalid when the restore button is rate limited", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://localhost:3000");
    mocks.checkBookRecoveryRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    const { createRecoveryToken } = await import("@/lib/bookRecovery");
    const token = createRecoveryToken("user@example.com");

    const { POST } = await import("@/app/api/books/recover/redeem/route");
    const response = await POST(
      new Request("http://localhost:3000/api/books/recover/redeem", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          origin: "http://localhost:3000",
        },
        body: new URLSearchParams({ token }).toString(),
      })
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost:3000/recover?error=busy");
    // The link was not spent: it still works once the limit resets.
    expect(mocks.recoveryTokenUpdateMany).not.toHaveBeenCalled();
  });
});
