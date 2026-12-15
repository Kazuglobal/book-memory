import { afterEach, describe, expect, it, vi } from "vitest";

const getUsdPerJpyRate = vi.fn();
vi.mock("@/lib/fxRate", () => ({ getUsdPerJpyRate }));

describe("GET /api/fx-rate", () => {
  afterEach(() => {
    getUsdPerJpyRate.mockReset();
  });

  it("returns the day's rate with an hour of browser caching", async () => {
    getUsdPerJpyRate.mockResolvedValue({ usdPerJpy: 0.0065, date: "2026-12-12" });
    const { GET } = await import("@/app/api/fx-rate/route");
    const response = await GET();

    expect(await response.json()).toEqual({
      success: true,
      data: { usdPerJpy: 0.0065, date: "2026-12-12" },
    });
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });

  it("returns null data, retried sooner, when no rate is available", async () => {
    getUsdPerJpyRate.mockResolvedValue(null);
    const { GET } = await import("@/app/api/fx-rate/route");
    const response = await GET();

    expect(await response.json()).toEqual({ success: true, data: null });
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
  });
});
