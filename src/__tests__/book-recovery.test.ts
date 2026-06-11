import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindMany: vi.fn(),
  sendEmail: vi.fn(),
  isEmailConfigured: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findMany: mocks.paymentFindMany,
    },
  },
}));

vi.mock("@/lib/email", () => ({
  sendEmail: mocks.sendEmail,
  isEmailConfigured: mocks.isEmailConfigured,
}));

const PAID_BOOK = {
  book: {
    id: "clxbookidvalidabcde12345",
    ownerTokenSalt: "salt-1",
    status: "completed",
  },
};

describe("book recovery tokens (audit H-1)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("round-trips a token back to the normalized email", async () => {
    const { createRecoveryToken, verifyRecoveryToken } = await import(
      "@/lib/bookRecovery"
    );

    const token = createRecoveryToken("  User@Example.COM ");
    expect(verifyRecoveryToken(token)).toEqual({ email: "user@example.com" });
  });

  it("rejects an expired token", async () => {
    const { createRecoveryToken, verifyRecoveryToken } = await import(
      "@/lib/bookRecovery"
    );

    const issuedAt = Date.now() - 60 * 60 * 1000;
    const token = createRecoveryToken("user@example.com", issuedAt);
    expect(verifyRecoveryToken(token)).toBeNull();
  });

  it("rejects a tampered token", async () => {
    const { createRecoveryToken, verifyRecoveryToken } = await import(
      "@/lib/bookRecovery"
    );

    const token = createRecoveryToken("user@example.com");
    const [payload, signature] = token.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({ email: "attacker@example.com", exp: Date.now() + 60_000 })
    ).toString("base64url");

    expect(verifyRecoveryToken(`${forgedPayload}.${signature}`)).toBeNull();
    expect(verifyRecoveryToken(`${payload}.invalid`)).toBeNull();
  });

  it("collects only completed/partial books with salts, deduplicated", async () => {
    mocks.paymentFindMany.mockResolvedValue([
      PAID_BOOK,
      PAID_BOOK,
      { book: { id: "book_failed", ownerTokenSalt: "salt-2", status: "failed" } },
      { book: { id: "book_no_salt", ownerTokenSalt: null, status: "completed" } },
      { book: null },
    ]);

    const { findRecoverableBooks } = await import("@/lib/bookRecovery");
    const books = await findRecoverableBooks("user@example.com");

    expect(books).toEqual([
      { id: "clxbookidvalidabcde12345", ownerTokenSalt: "salt-1" },
    ]);
    expect(mocks.paymentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "paid",
          email: { equals: "user@example.com", mode: "insensitive" },
        }),
      })
    );
  });
});

describe("book recovery API (audit H-1)", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://localhost:3000");
    mocks.isEmailConfigured.mockReturnValue(true);
    mocks.sendEmail.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("sends a recovery email when paid books exist", async () => {
    mocks.paymentFindMany.mockResolvedValue([PAID_BOOK]);

    const { POST } = await import("@/app/api/books/recover/route");
    const response = await POST(
      new Request("http://localhost:3000/api/books/recover", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ email: "user@example.com" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "user@example.com",
        text: expect.stringContaining("/api/books/recover?token="),
      })
    );
  });

  it("returns the same success response without sending mail when no books match", async () => {
    mocks.paymentFindMany.mockResolvedValue([]);

    const { POST } = await import("@/app/api/books/recover/route");
    const response = await POST(
      new Request("http://localhost:3000/api/books/recover", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ email: "stranger@example.com" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("rejects malformed email addresses", async () => {
    const { POST } = await import("@/app/api/books/recover/route");
    const response = await POST(
      new Request("http://localhost:3000/api/books/recover", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ email: "not-an-email" }),
      })
    );

    expect(response.status).toBe(400);
    expect(mocks.paymentFindMany).not.toHaveBeenCalled();
  });

  it("responds 503 when no email driver is configured", async () => {
    mocks.isEmailConfigured.mockReturnValue(false);

    const { POST } = await import("@/app/api/books/recover/route");
    const response = await POST(
      new Request("http://localhost:3000/api/books/recover", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ email: "user@example.com" }),
      })
    );

    expect(response.status).toBe(503);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("re-issues owner cookies and redirects to the library for a valid link", async () => {
    mocks.paymentFindMany.mockResolvedValue([PAID_BOOK]);

    const { createRecoveryToken } = await import("@/lib/bookRecovery");
    const token = createRecoveryToken("user@example.com");

    const { GET } = await import("@/app/api/books/recover/route");
    const response = await GET(
      new Request(
        `http://localhost:3000/api/books/recover?token=${encodeURIComponent(token)}`
      )
    );

    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.status).toBeLessThan(400);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/library?recovered=1"
    );
    expect(response.headers.get("set-cookie")).toContain(
      "ehon_owner_clxbookidvalidabcde12345="
    );
  });

  it("redirects to the recovery page when the token is invalid", async () => {
    const { GET } = await import("@/app/api/books/recover/route");
    const response = await GET(
      new Request("http://localhost:3000/api/books/recover?token=garbage")
    );

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/recover?error=invalid"
    );
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
