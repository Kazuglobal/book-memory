import { afterEach, describe, expect, it, vi } from "vitest";

describe("shelf rate limit", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("allows requests until the configured limit and then blocks", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkShelfCreationRateLimit, resetRateLimitStateForTests } = await import(
      "@/lib/rateLimit"
    );
    resetRateLimitStateForTests();

    expect((await checkShelfCreationRateLimit("203.0.113.1")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("203.0.113.1")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("203.0.113.1")).allowed).toBe(true);

    const blocked = await checkShelfCreationRateLimit("203.0.113.1");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("expires the sliding window after enough time passes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkShelfCreationRateLimit, resetRateLimitStateForTests } = await import(
      "@/lib/rateLimit"
    );
    resetRateLimitStateForTests();

    expect((await checkShelfCreationRateLimit("203.0.113.2")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("203.0.113.2")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("203.0.113.2")).allowed).toBe(true);

    vi.advanceTimersByTime(10 * 60 * 1000 + 1000);

    expect((await checkShelfCreationRateLimit("203.0.113.2")).allowed).toBe(true);
  });

  it("unknown クライアントキーも共有バケットで制限する", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkShelfCreationRateLimit, resetRateLimitStateForTests } = await import(
      "@/lib/rateLimit"
    );
    resetRateLimitStateForTests();

    expect((await checkShelfCreationRateLimit("unknown")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("unknown")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("unknown")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("unknown")).allowed).toBe(false);
  });

  it("tracks limits independently per client key", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkShelfCreationRateLimit, resetRateLimitStateForTests } = await import(
      "@/lib/rateLimit"
    );
    resetRateLimitStateForTests();

    expect((await checkShelfCreationRateLimit("203.0.113.10")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("203.0.113.10")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("203.0.113.10")).allowed).toBe(true);
    expect((await checkShelfCreationRateLimit("203.0.113.10")).allowed).toBe(false);

    expect((await checkShelfCreationRateLimit("203.0.113.11")).allowed).toBe(true);
  });

  it("does not trust raw x-forwarded-for unless explicitly enabled", async () => {
    const { getClientKey } = await import("@/lib/rateLimit");

    const request = new Request("http://localhost/api/shelves", {
      headers: {
        "x-forwarded-for": "198.51.100.25",
      },
    });

    expect(getClientKey(request)).toBe("unknown");
  });

  it("trusts the Vercel proxy header when running on Vercel", async () => {
    vi.stubEnv("VERCEL", "1");
    const { getClientKey } = await import("@/lib/rateLimit");

    const request = new Request("http://localhost/api/shelves", {
      headers: {
        "x-vercel-forwarded-for": "198.51.100.40, 10.0.0.1",
      },
    });

    expect(getClientKey(request)).toBe("198.51.100.40");
  });

  it("ignores foreign provider headers that the platform does not set", async () => {
    // On Vercel, cf-connecting-ip/fly-client-ip/etc. are NOT set by the edge and
    // are therefore fully attacker-controlled. They must not key the limiter.
    vi.stubEnv("VERCEL", "1");
    const { getClientKey } = await import("@/lib/rateLimit");

    const request = new Request("http://localhost/api/shelves", {
      headers: {
        "cf-connecting-ip": "198.51.100.99",
        "fly-client-ip": "203.0.113.99",
        "true-client-ip": "192.0.2.99",
      },
    });

    expect(getClientKey(request)).toBe("unknown");
  });

  it("honors an explicit RATELIMIT_TRUSTED_PROXY platform selection", async () => {
    vi.stubEnv("RATELIMIT_TRUSTED_PROXY", "cloudflare");
    const { getClientKey } = await import("@/lib/rateLimit");

    const request = new Request("http://localhost/api/shelves", {
      headers: {
        "cf-connecting-ip": "198.51.100.42",
        "x-vercel-forwarded-for": "10.0.0.1",
      },
    });

    expect(getClientKey(request)).toBe("198.51.100.42");
  });

  it("allows frequent verify polling on its own generous bucket, then caps abuse", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkCheckoutVerifyRateLimit, resetRateLimitStateForTests } = await import(
      "@/lib/rateLimit"
    );
    resetRateLimitStateForTests();

    // 10 minutes of 2-second polling (~300 requests, the full maxDuration=600s
    // generation window plus reloads) must never be throttled.
    for (let i = 0; i < 600; i++) {
      expect((await checkCheckoutVerifyRateLimit("203.0.113.30")).allowed).toBe(true);
    }

    const blocked = await checkCheckoutVerifyRateLimit("203.0.113.30");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("keeps the verify bucket independent from checkout creation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const {
      checkCheckoutRateLimit,
      checkCheckoutVerifyRateLimit,
      resetRateLimitStateForTests,
    } = await import("@/lib/rateLimit");
    resetRateLimitStateForTests();

    // Exhaust the checkout-creation bucket for this key.
    for (let i = 0; i < 10; i++) {
      expect((await checkCheckoutRateLimit("203.0.113.31")).allowed).toBe(true);
    }
    expect((await checkCheckoutRateLimit("203.0.113.31")).allowed).toBe(false);

    // Verify polling on the same key is unaffected.
    expect((await checkCheckoutVerifyRateLimit("203.0.113.31")).allowed).toBe(true);
  });

  it("uses Redis REST counters when a shared rate limit store is configured", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));
    vi.stubEnv("KV_REST_API_URL", "https://example-kv.upstash.io");
    vi.stubEnv("KV_REST_API_TOKEN", "token");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue([{ result: 11 }, { result: 1 }]),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { checkCheckoutRateLimit } = await import("@/lib/rateLimit");
    const result = await checkCheckoutRateLimit("198.51.100.55");

    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example-kv.upstash.io/pipeline",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer token",
        }),
      })
    );
  });

  it("fails closed for checkout rate limiting in production when no shared store is configured", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { checkCheckoutRateLimit } = await import("@/lib/rateLimit");
    const result = await checkCheckoutRateLimit("198.51.100.60");

    expect(result).toEqual({ allowed: false, retryAfterSeconds: 60 });
    consoleError.mockRestore();
  });

  it("limits public engagement reads to protect the shared store", async () => {
    const { checkShareEngagementRateLimit, resetRateLimitStateForTests } = await import(
      "@/lib/rateLimit"
    );
    resetRateLimitStateForTests();

    for (let i = 0; i < 120; i++) {
      expect(
        (await checkShareEngagementRateLimit("203.0.113.5")).allowed
      ).toBe(true);
    }

    const blocked = await checkShareEngagementRateLimit("203.0.113.5");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("limits public share comments before moderation can be abused", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-17T00:00:00.000Z"));

    const { checkShareCommentRateLimit, resetRateLimitStateForTests } = await import(
      "@/lib/rateLimit"
    );
    resetRateLimitStateForTests();

    for (let i = 0; i < 5; i++) {
      expect((await checkShareCommentRateLimit("198.51.100.70")).allowed).toBe(true);
    }

    const blocked = await checkShareCommentRateLimit("198.51.100.70");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("fails closed for public mutation rate limiting in production when no shared store is configured", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { checkShareLikeRateLimit } = await import("@/lib/rateLimit");
    const result = await checkShareLikeRateLimit("198.51.100.80");

    expect(result).toEqual({ allowed: false, retryAfterSeconds: 60 });
    consoleError.mockRestore();
  });
});

describe("trusted client key source (audit M-3)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("reports no trusted source by default", async () => {
    const { hasTrustedClientKeySource } = await import("@/lib/rateLimit");
    expect(hasTrustedClientKeySource()).toBe(false);
  });

  it("reports a trusted source on Vercel auto-detection", async () => {
    vi.stubEnv("VERCEL", "1");
    const { hasTrustedClientKeySource } = await import("@/lib/rateLimit");
    expect(hasTrustedClientKeySource()).toBe(true);
  });

  it("reports a trusted source with an explicit platform selection", async () => {
    vi.stubEnv("RATELIMIT_TRUSTED_PROXY", "cloudflare");
    const { hasTrustedClientKeySource } = await import("@/lib/rateLimit");
    expect(hasTrustedClientKeySource()).toBe(true);
  });

  it("reports a trusted source when TRUST_PROXY_HEADERS is enabled", async () => {
    vi.stubEnv("TRUST_PROXY_HEADERS", "true");
    const { hasTrustedClientKeySource } = await import("@/lib/rateLimit");
    expect(hasTrustedClientKeySource()).toBe(true);
  });

  it("emits [ALERT][rate_limit_unknown_client] once when degrading to unknown in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { getClientKey } = await import("@/lib/rateLimit");
    const request = new Request("http://localhost/api/shelves");

    expect(getClientKey(request)).toBe("unknown");
    expect(getClientKey(request)).toBe("unknown");

    const alertCalls = consoleError.mock.calls.filter((call) =>
      String(call[0]).includes("[ALERT][rate_limit_unknown_client]")
    );
    expect(alertCalls).toHaveLength(1);
    consoleError.mockRestore();
  });

  it("does not alert when degrading to unknown outside production", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { getClientKey } = await import("@/lib/rateLimit");
    const request = new Request("http://localhost/api/shelves");

    expect(getClientKey(request)).toBe("unknown");

    const alertCalls = consoleError.mock.calls.filter((call) =>
      String(call[0]).includes("[ALERT][rate_limit_unknown_client]")
    );
    expect(alertCalls).toHaveLength(0);
    consoleError.mockRestore();
  });
});

describe("share view rate limit (audit L-3)", () => {
  afterEach(async () => {
    const { resetRateLimitStateForTests } = await import("@/lib/rateLimit");
    resetRateLimitStateForTests();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("allows generous public share reading, then caps bulk scraping", async () => {
    const { checkShareViewRateLimit, resetRateLimitStateForTests } = await import(
      "@/lib/rateLimit"
    );
    resetRateLimitStateForTests();

    for (let i = 0; i < 300; i += 1) {
      expect((await checkShareViewRateLimit("198.51.100.90")).allowed).toBe(true);
    }

    const blocked = await checkShareViewRateLimit("198.51.100.90");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });
});
