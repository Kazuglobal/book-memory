import { afterEach, describe, expect, it, vi } from "vitest";

describe("shelf rate limit", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  it("allows requests until the configured limit and then blocks", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkShelfCreationRateLimit, resetShelfCreationRateLimit } = await import(
      "@/lib/rateLimit"
    );
    resetShelfCreationRateLimit();

    expect(checkShelfCreationRateLimit("203.0.113.1").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("203.0.113.1").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("203.0.113.1").allowed).toBe(true);

    const blocked = checkShelfCreationRateLimit("203.0.113.1");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("expires the sliding window after enough time passes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkShelfCreationRateLimit, resetShelfCreationRateLimit } = await import(
      "@/lib/rateLimit"
    );
    resetShelfCreationRateLimit();

    expect(checkShelfCreationRateLimit("203.0.113.2").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("203.0.113.2").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("203.0.113.2").allowed).toBe(true);

    vi.advanceTimersByTime(10 * 60 * 1000 + 1000);

    expect(checkShelfCreationRateLimit("203.0.113.2").allowed).toBe(true);
  });

  it("unknown クライアントキーは常にレートリミットを通過する", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkShelfCreationRateLimit, resetShelfCreationRateLimit } = await import(
      "@/lib/rateLimit"
    );
    resetShelfCreationRateLimit();

    // SHELF_CREATION_LIMIT(3)を超えても "unknown" は always allowed
    expect(checkShelfCreationRateLimit("unknown").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("unknown").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("unknown").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("unknown").allowed).toBe(true);
  });

  it("tracks limits independently per client key", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-11T00:00:00.000Z"));

    const { checkShelfCreationRateLimit, resetShelfCreationRateLimit } = await import(
      "@/lib/rateLimit"
    );
    resetShelfCreationRateLimit();

    expect(checkShelfCreationRateLimit("203.0.113.10").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("203.0.113.10").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("203.0.113.10").allowed).toBe(true);
    expect(checkShelfCreationRateLimit("203.0.113.10").allowed).toBe(false);

    expect(checkShelfCreationRateLimit("203.0.113.11").allowed).toBe(true);
  });
});
