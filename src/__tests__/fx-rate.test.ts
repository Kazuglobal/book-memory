import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FX_RATE_SOURCE_URL,
  formatApproxUsd,
  getUsdPerJpyRate,
  parseFxRateResponse,
  resetFxRateCacheForTests,
} from "@/lib/fxRate";

const NOW = new Date("2026-12-15T03:00:00Z");
const GOOD = { date: "2026-12-12", base: "JPY", quote: "USD", rate: 0.0065 };

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("parseFxRateResponse", () => {
  it("accepts a recent JPY→USD ECB rate", () => {
    expect(parseFxRateResponse(GOOD, NOW)).toEqual({ usdPerJpy: 0.0065, date: "2026-12-12" });
  });

  it("rejects the wrong pair, broken numbers and stale or future dates", () => {
    expect(parseFxRateResponse({ ...GOOD, base: "EUR" }, NOW)).toBeNull();
    expect(parseFxRateResponse({ ...GOOD, quote: "EUR" }, NOW)).toBeNull();
    expect(parseFxRateResponse({ ...GOOD, rate: "0.0065" }, NOW)).toBeNull();
    expect(parseFxRateResponse({ ...GOOD, rate: 153 }, NOW)).toBeNull();
    expect(parseFxRateResponse({ ...GOOD, rate: 0 }, NOW)).toBeNull();
    expect(parseFxRateResponse({ ...GOOD, date: "2026-12-01" }, NOW)).toBeNull();
    expect(parseFxRateResponse({ ...GOOD, date: "2026-12-20" }, NOW)).toBeNull();
    expect(parseFxRateResponse({ ...GOOD, date: "yesterday" }, NOW)).toBeNull();
    expect(parseFxRateResponse(null, NOW)).toBeNull();
  });
});

describe("getUsdPerJpyRate", () => {
  afterEach(() => {
    resetFxRateCacheForTests();
    vi.restoreAllMocks();
  });

  it("fetches the ECB rate once and reuses it within the day", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(okResponse(GOOD));

    expect(await getUsdPerJpyRate(fetchImpl, NOW)).toEqual({ usdPerJpy: 0.0065, date: "2026-12-12" });
    expect(await getUsdPerJpyRate(fetchImpl, new Date("2026-12-15T20:00:00Z"))).toEqual({
      usdPerJpy: 0.0065,
      date: "2026-12-12",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(FX_RATE_SOURCE_URL);
    expect((init as { cf?: { cacheTtl: number } }).cf?.cacheTtl).toBe(86400);
  });

  it("fetches again the next day", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okResponse(GOOD))
      .mockResolvedValueOnce(okResponse({ ...GOOD, date: "2026-12-15", rate: 0.0066 }));

    await getUsdPerJpyRate(fetchImpl, NOW);
    expect(await getUsdPerJpyRate(fetchImpl, new Date("2026-12-16T04:00:00Z"))).toEqual({
      usdPerJpy: 0.0066,
      date: "2026-12-15",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("returns null when the source fails or answers nonsense", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await getUsdPerJpyRate(vi.fn().mockRejectedValue(new Error("down")), NOW)).toBeNull();
    expect(
      await getUsdPerJpyRate(vi.fn().mockResolvedValue(new Response("busy", { status: 503 })), NOW)
    ).toBeNull();
    expect(
      await getUsdPerJpyRate(vi.fn().mockResolvedValue(okResponse({ ...GOOD, rate: 150 })), NOW)
    ).toBeNull();
  });
});

describe("formatApproxUsd", () => {
  it("formats a yen amount in dollars and cents", () => {
    expect(formatApproxUsd(980, 0.0065)).toBe("$6.37");
    expect(formatApproxUsd(1480, 0.0065)).toBe("$9.62");
  });

  it("shows nothing for free items or a missing rate", () => {
    expect(formatApproxUsd(0, 0.0065)).toBeNull();
    expect(formatApproxUsd(980, null)).toBeNull();
    expect(formatApproxUsd(980, Number.NaN)).toBeNull();
  });
});
