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
});
