// Approximate US-dollar amounts for English readers. Checkout always charges
// JPY (src/app/api/checkout/route.ts); the dollar figure is only a guide, so any
// failure here hides it rather than guessing.
//
// Source: the European Central Bank reference rate, served without a key by
// Frankfurter (https://frankfurter.dev). The ECB publishes once per working
// day, so the rate is fetched at most once a day per isolate and the upstream
// subrequest is also cached at the Cloudflare edge for a day.

export const FX_RATE_SOURCE_URL = "https://api.frankfurter.dev/v2/providers/ecb/rate/JPY/USD";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
// Weekends and ECB holidays leave the latest rate a few days old; past a week
// something is wrong upstream and the figure would mislead.
const MAX_RATE_AGE_MS = 7 * ONE_DAY_MS;
// USD per JPY has stayed far inside this band for decades; anything outside it
// is a broken response, not a market move.
const MIN_USD_PER_JPY = 0.002;
const MAX_USD_PER_JPY = 0.02;
const FETCH_TIMEOUT_MS = 3000;

export interface UsdPerJpyRate {
  /** US dollars for one yen. */
  usdPerJpy: number;
  /** The ECB reference date the rate belongs to (YYYY-MM-DD). */
  date: string;
}

export function parseFxRateResponse(body: unknown, now: Date = new Date()): UsdPerJpyRate | null {
  if (body === null || typeof body !== "object") return null;
  const { base, quote, rate, date } = body as Record<string, unknown>;
  if (typeof base !== "string" || base.toUpperCase() !== "JPY") return null;
  if (typeof quote !== "string" || quote.toUpperCase() !== "USD") return null;
  if (typeof rate !== "number" || !Number.isFinite(rate)) return null;
  if (rate < MIN_USD_PER_JPY || rate > MAX_USD_PER_JPY) return null;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const rateTime = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(rateTime)) return null;
  const age = now.getTime() - rateTime;
  if (age > MAX_RATE_AGE_MS || age < -ONE_DAY_MS) return null;
  return { usdPerJpy: rate, date };
}

let cached: { value: UsdPerJpyRate; fetchedAt: number } | null = null;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** The day's JPY→USD reference rate, or null when it can't be trusted right now. */
export async function getUsdPerJpyRate(
  fetchImpl: FetchLike = fetch,
  now: Date = new Date()
): Promise<UsdPerJpyRate | null> {
  if (cached && now.getTime() - cached.fetchedAt < ONE_DAY_MS) {
    const stillFresh = parseFxRateResponse(
      { base: "JPY", quote: "USD", rate: cached.value.usdPerJpy, date: cached.value.date },
      now
    );
    if (stillFresh) return stillFresh;
  }

  try {
    const init: RequestInit & { cf?: { cacheTtl: number; cacheEverything: boolean } } = {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      // Cloudflare Workers: keep the upstream answer at the edge for a day.
      cf: { cacheTtl: ONE_DAY_MS / 1000, cacheEverything: true },
    };
    const response = await fetchImpl(FX_RATE_SOURCE_URL, init);
    if (!response.ok) {
      console.warn(`[fx_rate] upstream returned ${response.status}`);
      return null;
    }
    const value = parseFxRateResponse(await response.json(), now);
    if (!value) {
      console.warn("[fx_rate] upstream response failed validation");
      return null;
    }
    cached = { value, fetchedAt: now.getTime() };
    return value;
  } catch (error) {
    console.warn("[fx_rate] fetch failed", error);
    return null;
  }
}

export function resetFxRateCacheForTests(): void {
  cached = null;
}

const USD_FORMAT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$6.37" for a yen amount, or null for free items and unusable rates. */
export function formatApproxUsd(yen: number, usdPerJpy: number | null | undefined): string | null {
  if (!usdPerJpy || !Number.isFinite(usdPerJpy) || yen <= 0) return null;
  return USD_FORMAT.format(yen * usdPerJpy);
}
