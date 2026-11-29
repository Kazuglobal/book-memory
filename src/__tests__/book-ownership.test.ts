import { afterEach, describe, expect, it, vi } from "vitest";

describe("book ownership", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("accepts a matching owner cookie", async () => {
    const { assertCanEditBook, createBookOwnerCookie } = await import(
      "@/lib/bookOwnership"
    );
    const cookie = createBookOwnerCookie("book_1", "salt_123");
    const request = new Request("http://localhost", {
      headers: {
        cookie: `${cookie.name}=${cookie.value}`,
      },
    });

    await expect(assertCanEditBook(request, "book_1", "salt_123")).resolves.toBe(true);
  });

  it("rejects a missing owner cookie", async () => {
    const { assertCanEditBook } = await import("@/lib/bookOwnership");
    const request = new Request("http://localhost");

    await expect(assertCanEditBook(request, "book_1", "salt_123")).resolves.toBe(false);
  });

  it("rejects an invalid owner cookie", async () => {
    const { assertCanEditBook, getBookOwnerCookieName } = await import(
      "@/lib/bookOwnership"
    );
    const request = new Request("http://localhost", {
      headers: {
        cookie: `${getBookOwnerCookieName("book_1")}=invalid-token`,
      },
    });

    await expect(assertCanEditBook(request, "book_1", "salt_123")).resolves.toBe(false);
  });

  it("does not fall back to Stripe secrets for book ownership signing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BOOK_OWNER_SECRET", "");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "stripe-webhook-secret");
    vi.stubEnv("STRIPE_SECRET_KEY", "stripe-secret-key");

    const { createBookOwnerCookie } = await import("@/lib/bookOwnership");

    expect(() => createBookOwnerCookie("book_1", "salt_123")).toThrow(
      "Missing required environment variable: BOOK_OWNER_SECRET"
    );
  });

  it("enforces the 6-hour checkout claim window relative to book creation and fails closed on invalid dates (SUX-07)", async () => {
    const { CHECKOUT_CLAIM_TTL_MS, isCheckoutClaimWindowOpen } = await import(
      "@/lib/bookOwnership"
    );
    const now = Date.UTC(2026, 10, 29, 12, 0, 0);

    expect(isCheckoutClaimWindowOpen(new Date(now - CHECKOUT_CLAIM_TTL_MS), now)).toBe(true);
    expect(isCheckoutClaimWindowOpen(new Date(now - CHECKOUT_CLAIM_TTL_MS - 1), now)).toBe(false);
    expect(isCheckoutClaimWindowOpen(new Date(Number.NaN), now)).toBe(false);
  });

  it("stores only a one-way SHA-256 verifier for checkout claim tokens and refuses direct replay of the DB value", async () => {
    const { hashCheckoutClaimToken, matchesCheckoutClaimToken } = await import(
      "@/lib/bookOwnership"
    );
    const rawToken = "11111111-2222-4333-8444-555555555555";
    const storedVerifier = hashCheckoutClaimToken(rawToken);

    expect(storedVerifier).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(storedVerifier).not.toContain(rawToken);
    expect(matchesCheckoutClaimToken(storedVerifier, rawToken)).toBe(true);
    // A leaked DB value must NEVER work directly as a cookie value.
    expect(matchesCheckoutClaimToken(storedVerifier, storedVerifier)).toBe(false);
    expect(matchesCheckoutClaimToken(rawToken, rawToken)).toBe(false);
    expect(matchesCheckoutClaimToken(storedVerifier, null)).toBe(false);
  });
});
