import { describe, expect, it, vi } from "vitest";

// UX-18: without a configured time zone, next-intl formatted dates in the
// server's zone (UTC on Cloudflare Workers) and again in the reader's browser
// (JST), so a book made after 15:00 UTC showed the previous day and React
// reported a hydration mismatch. The service runs in Japan.

vi.mock("next-intl/server", () => ({
  getRequestConfig: <T,>(factory: T) => factory,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

describe("next-intl request config", () => {
  it.each(["ja", "en"] as const)("formats dates in Japan time for %s", async (locale) => {
    const { default: requestConfig } = await import("@/i18n/request");
    const config = await (
      requestConfig as unknown as (params: { locale: string }) => Promise<{ timeZone?: string }>
    )({ locale });
    expect(config.timeZone).toBe("Asia/Tokyo");
  });
});
