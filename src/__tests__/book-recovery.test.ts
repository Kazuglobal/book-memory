import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindMany: vi.fn(),
  recoveryTokenCreate: vi.fn(),
  recoveryTokenUpdateMany: vi.fn(),
  sendEmail: vi.fn(),
  isEmailConfigured: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findMany: mocks.paymentFindMany,
    },
    recoveryToken: {
      create: mocks.recoveryTokenCreate,
      updateMany: mocks.recoveryTokenUpdateMany,
    },
  },
}));

vi.mock("@/lib/email", () => ({
  sendEmail: mocks.sendEmail,
  isEmailConfigured: mocks.isEmailConfigured,
}));

const PAID_BOOK = {
  status: "paid",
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
    expect(verifyRecoveryToken(token)).toEqual({
      email: "user@example.com",
      locale: "ja",
    });
  });

  it("round-trips the requested locale in the signed token", async () => {
    const { createRecoveryToken, verifyRecoveryToken } = await import(
      "@/lib/bookRecovery"
    );

    const token = createRecoveryToken("user@example.com", Date.now(), "en");
    expect(verifyRecoveryToken(token)).toEqual({
      email: "user@example.com",
      locale: "en",
    });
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
      { status: "paid", book: { id: "book_failed", ownerTokenSalt: "salt-2", status: "failed" } },
      { status: "paid", book: { id: "book_no_salt", ownerTokenSalt: null, status: "completed" } },
      { status: "paid", book: null },
    ]);

    const { findRecoverableBooks } = await import("@/lib/bookRecovery");
    const books = await findRecoverableBooks("user@example.com");

    expect(books).toEqual([
      { id: "clxbookidvalidabcde12345", ownerTokenSalt: "salt-1" },
    ]);
    expect(mocks.paymentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ["paid", "refunded", "paid_generation_failed"] },
          email: "user@example.com",
          // Pack seats carry the organizer's email: never recover them by email.
          shelfPackId: null,
        }),
      })
    );
  });

  it("recovers a refunded partial book but not other refunded books", async () => {
    mocks.paymentFindMany.mockResolvedValue([
      // Partial book: refunded automatically, still the reader's to keep.
      { status: "refunded", book: { id: "book_partial", ownerTokenSalt: "salt-p", status: "partial" } },
      // Refunded for another reason (duplicate charge, dispute): no access.
      { status: "refunded", book: { id: "book_done", ownerTokenSalt: "salt-d", status: "completed" } },
      { status: "paid_generation_failed", book: { id: "book_stuck", ownerTokenSalt: "salt-s", status: "completed" } },
    ]);

    const { findRecoverableBooks } = await import("@/lib/bookRecovery");
    const books = await findRecoverableBooks("user@example.com");

    expect(books).toEqual([{ id: "book_partial", ownerTokenSalt: "salt-p" }]);
  });
});

describe("book recovery API (audit H-1)", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://localhost:3000");
    mocks.isEmailConfigured.mockReturnValue(true);
    mocks.sendEmail.mockResolvedValue(undefined);
    mocks.recoveryTokenCreate.mockResolvedValue({});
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

  it("signs the English locale into an English recovery link", async () => {
    mocks.paymentFindMany.mockResolvedValue([PAID_BOOK]);

    const { POST, GET } = await import("@/app/api/books/recover/route");
    await POST(
      new Request("http://localhost:3000/api/books/recover", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          cookie: "NEXT_LOCALE=en",
        },
        body: JSON.stringify({ email: "user@example.com" }),
      })
    );

    const recoveryText = mocks.sendEmail.mock.calls[0]?.[0]?.text as string;
    const recoveryUrl = recoveryText
      .split("\n")
      .find((line) => line.startsWith("http://localhost:3000/api/books/recover?token="));
    expect(recoveryUrl).toBeTruthy();

    const response = await GET(new Request(recoveryUrl!));
    expect(response.headers.get("location")).toContain("/recover/confirm?token=");
    expect(response.headers.get("set-cookie")).toContain("NEXT_LOCALE=en");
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

  it("limits a normalized recipient without changing the response", async () => {
    vi.stubEnv("RATELIMIT_TRUSTED_PROXY", "cloudflare");
    mocks.paymentFindMany.mockResolvedValue([PAID_BOOK]);
    const { POST } = await import("@/app/api/books/recover/route");
    const submit = (email: string, client: string) => POST(new Request("http://localhost:3000/api/books/recover", {
      method: "POST",
      headers: { origin: "http://localhost:3000", "cf-connecting-ip": client },
      body: JSON.stringify({ email }),
    }));

    const first = await submit("user@example.com", "192.0.2.1");
    await submit("USER@example.com", "192.0.2.2");
    const capped = await submit(" user@example.com ", "192.0.2.3");
    expect(capped.status).toBe(first.status);
    expect(await capped.json()).toEqual(await first.json());
    expect(mocks.recoveryTokenCreate).toHaveBeenCalledTimes(2);
    expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
  });

  it("keeps delivery failures indistinguishable from a non-match", async () => {
    mocks.paymentFindMany.mockResolvedValue([PAID_BOOK]);
    mocks.sendEmail.mockRejectedValue(new Error("provider unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const { POST } = await import("@/app/api/books/recover/route");
    const response = await POST(
      new Request("http://localhost:3000/api/books/recover", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ email: "user@example.com" }),
      })
    );

    expect(response.status).toBe(200);
    expect((await response.json()).success).toBe(true);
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

  it("shows a confirmation page for a valid link without consuming it", async () => {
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
    expect(response.headers.get("location")).toContain(
      "http://localhost:3000/recover/confirm?token="
    );
    expect(mocks.recoveryTokenUpdateMany).not.toHaveBeenCalled();
  });

  it("atomically consumes a valid token and re-issues owner cookies", async () => {
    mocks.paymentFindMany.mockResolvedValue([PAID_BOOK]);
    mocks.recoveryTokenUpdateMany.mockResolvedValue({ count: 1 });

    const { createRecoveryToken } = await import("@/lib/bookRecovery");
    const token = createRecoveryToken("user@example.com");
    const { POST } = await import("@/app/api/books/recover/redeem/route");
    const response = await POST(
      new Request("http://localhost:3000/api/books/recover/redeem", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({ token }),
      })
    );

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/library?recovered=1"
    );
    expect(response.headers.get("set-cookie")).toContain(
      "ehon_owner_clxbookidvalidabcde12345="
    );
    expect(mocks.recoveryTokenUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ consumedAt: null }),
      })
    );
  });

  it("rejects a reused token", async () => {
    mocks.recoveryTokenUpdateMany.mockResolvedValue({ count: 0 });

    const { createRecoveryToken } = await import("@/lib/bookRecovery");
    const token = createRecoveryToken("user@example.com");
    const { POST } = await import("@/app/api/books/recover/redeem/route");
    const response = await POST(
      new Request("http://localhost:3000/api/books/recover/redeem", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({ token }),
      })
    );

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/recover?error=invalid"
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

  it("allows exactly one winner when two concurrent redemptions race with the same token (E-REC-001)", async () => {
    mocks.paymentFindMany.mockResolvedValue([PAID_BOOK]);
    const spentHashes = new Set<string>();
    mocks.recoveryTokenUpdateMany.mockImplementation(
      async ({ where }: { where: { jtiHash: string; consumedAt: null } }) => {
        if (spentHashes.has(where.jtiHash)) {
          return { count: 0 };
        }
        spentHashes.add(where.jtiHash);
        return { count: 1 };
      }
    );

    const { createRecoveryToken } = await import("@/lib/bookRecovery");
    const token = createRecoveryToken("user@example.com");
    const { POST } = await import("@/app/api/books/recover/redeem/route");

    const makeRedeem = () =>
      POST(
        new Request("http://localhost:3000/api/books/recover/redeem", {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({ token }),
        })
      );

    const [r1, r2] = await Promise.all([makeRedeem(), makeRedeem()]);
    const locations = [
      r1.headers.get("location"),
      r2.headers.get("location"),
    ].sort();

    expect(locations).toEqual([
      "http://localhost:3000/library?recovered=1",
      "http://localhost:3000/recover?error=invalid",
    ]);
    const winner = r1.headers.get("location")?.includes("/library") ? r1 : r2;
    const loser = winner === r1 ? r2 : r1;
    expect(winner.headers.get("set-cookie")).toContain(
      "ehon_owner_clxbookidvalidabcde12345="
    );
    expect(loser.headers.get("set-cookie")).toBeNull();
  });

  it("allows separate tokens for the same email to be redeemed once each (E-REC-001)", async () => {
    mocks.paymentFindMany.mockResolvedValue([PAID_BOOK]);
    const spentHashes = new Set<string>();
    mocks.recoveryTokenUpdateMany.mockImplementation(
      async ({ where }: { where: { jtiHash: string } }) => {
        if (spentHashes.has(where.jtiHash)) {
          return { count: 0 };
        }
        spentHashes.add(where.jtiHash);
        return { count: 1 };
      }
    );

    const { createRecoveryToken } = await import("@/lib/bookRecovery");
    const token1 = createRecoveryToken("user@example.com");
    const token2 = createRecoveryToken("user@example.com");
    expect(token1).not.toBe(token2);

    const { POST } = await import("@/app/api/books/recover/redeem/route");
    const redeem = (token: string) =>
      POST(
        new Request("http://localhost:3000/api/books/recover/redeem", {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({ token }),
        })
      );

    const res1 = await redeem(token1);
    const res2 = await redeem(token2);
    const res1Replay = await redeem(token1);

    expect(res1.headers.get("location")).toBe(
      "http://localhost:3000/library?recovered=1"
    );
    expect(res2.headers.get("location")).toBe(
      "http://localhost:3000/library?recovered=1"
    );
    expect(res1Replay.headers.get("location")).toBe(
      "http://localhost:3000/recover?error=invalid"
    );
  });
});
