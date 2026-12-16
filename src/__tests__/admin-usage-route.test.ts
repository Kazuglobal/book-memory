import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../app/admin/usage/route";

const metrics = vi.hoisted(() => vi.fn());
vi.mock("@/lib/adminUsageMetrics", () => ({ getAdminUsageMetrics: metrics }));

// Synthetic credential, never used outside the in-process test.
const password = "only-a-test-password-01234567890123";
const valid = "Basic " + Buffer.from(`admin:${password}`).toString("base64");
const report = {
  periodDays: 30, asOf: "2026-12-16T10:20:00.000Z", periodStartAt: "2026-11-16T15:00:00.000Z",
  books: { total: 11, completed: 8, partial: 1, generating: 1, failed: 1, other: 0, createdInPeriod: 4 },
  ai: {
    available: true, startedAt: "2026-12-15T02:00:00.000Z", requests: 12, succeeded: 11, failed: 1,
    byOperation: [{ provider: "gemini", model: '<script>alert("bad")</script>', operation: "text", requests: 12, succeeded: 11, failed: 1 }],
  },
};

function request(authorization?: string, url = "https://omoidana.com/admin/usage?days=30") {
  return new Request(url, { headers: authorization ? { authorization } : {} });
}

afterEach(() => {
  vi.unstubAllEnvs();
  metrics.mockReset();
});

describe("administrator usage route", () => {
  it("fails closed when disabled, a password is too short or production is requested over plain HTTP", async () => {
    vi.stubEnv("OMOIDANA_ADMIN_PASSWORD", "");
    expect((await GET(request(valid))).status).toBe(404);
    vi.stubEnv("OMOIDANA_ADMIN_PASSWORD", "too-short");
    expect((await GET(request(valid))).status).toBe(404);
    vi.stubEnv("OMOIDANA_ADMIN_PASSWORD", password);
    vi.stubEnv("NODE_ENV", "production");
    const plain = await GET(request(undefined, "http://omoidana.com/admin/usage"));
    expect(plain.status).toBe(404);
    expect(plain.headers.has("www-authenticate")).toBe(false);
    expect(metrics).not.toHaveBeenCalled();
  });

  it("rejects absent, malformed, incorrect and non-admin credentials without querying", async () => {
    vi.stubEnv("OMOIDANA_ADMIN_PASSWORD", password);
    for (const auth of [undefined, "Bearer fake", "Basic =", "Basic !!!!",
      "Basic " + Buffer.from("admin:wrong").toString("base64"),
      "Basic " + Buffer.from(`viewer:${password}`).toString("base64")]) {
      const result = await GET(request(auth));
      expect(result.status).toBe(401);
      expect(await result.text()).not.toContain("利用ダッシュボード");
      expect(result.headers.get("www-authenticate")).toMatch(/^Basic /);
      expect(result.headers.get("cache-control")).toContain("no-store");
    }
    expect(metrics).not.toHaveBeenCalled();
  });

  it("returns aggregate-only escaped HTML to authenticated requests with private cache/security policies", async () => {
    vi.stubEnv("OMOIDANA_ADMIN_PASSWORD", password);
    metrics.mockResolvedValue(report);
    const result = await GET(request(valid, "https://omoidana.com/admin/usage?days=7"));
    expect(result.status).toBe(200);
    expect(metrics).toHaveBeenCalledExactlyOnceWith(7);
    const body = await result.text();
    expect(body).toContain("全期間・生成完了");
    expect(body).toContain("利用ダッシュボード");
    expect(body).toContain("&lt;script&gt;alert(&quot;bad&quot;)&lt;/script&gt;");
    expect(body).not.toContain("<script>");
    expect(body).not.toContain(password);
    expect(result.headers.get("cache-control")).toMatch(/private, no-store/);
    expect(result.headers.get("cloudflare-cdn-cache-control")).toBe("no-store");
    expect(result.headers.get("vary")).toBe("Authorization");
    expect(result.headers.get("x-robots-tag")).toContain("noindex");
    expect(result.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("does not present absent measurements as zero and defaults invalid date filters", async () => {
    vi.stubEnv("OMOIDANA_ADMIN_PASSWORD", password);
    metrics.mockResolvedValue({ ...report, ai: { available: false, startedAt: null, requests: 0, succeeded: 0, failed: 0, byOperation: [] } });
    const result = await GET(request(valid, "https://omoidana.com/admin/usage?days=999999"));
    const body = await result.text();
    expect(metrics).toHaveBeenCalledExactlyOnceWith(30);
    expect(body).toContain("未計測を0件としては表示していません");
    expect(body).not.toContain("API呼び出し</dt>");
  });

  it("shows a new recorder without conflating no past data with zero usage", async () => {
    vi.stubEnv("OMOIDANA_ADMIN_PASSWORD", password);
    metrics.mockResolvedValue({ ...report, ai: { available: true, startedAt: null, requests: 0, succeeded: 0, failed: 0, byOperation: [] } });
    const result = await GET(request(valid));
    const body = await result.text();
    expect(body).toContain("API利用の記録はまだありません");
    expect(body).not.toContain("API呼び出し</dt>");
  });

  it("never sends query errors or cached data on database failure", async () => {
    vi.stubEnv("OMOIDANA_ADMIN_PASSWORD", password);
    metrics.mockRejectedValue(new Error("private table detail"));
    const result = await GET(request(valid));
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("private table detail");
    expect(result.headers.get("cache-control")).toContain("no-store");
  });
});
