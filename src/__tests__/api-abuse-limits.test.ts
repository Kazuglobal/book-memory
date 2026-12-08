import { afterEach, describe, expect, it, vi } from "vitest";
import { createSqliteD1 } from "@/test-utils/sqliteD1";
import { rejectOverloadedApiRequest } from "@/lib/workerApiRateLimit";
import {
  checkFreeBookVerificationRateLimit,
  checkRateLimit,
  checkRecoveryEmailSendRateLimit,
  checkShelfCreationRateLimit,
} from "@/lib/rateLimit";

const { getCloudflareEnv } = vi.hoisted(() => ({ getCloudflareEnv: vi.fn() }));
vi.mock("@/lib/cloudflare", () => ({ getCloudflareEnv }));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  getCloudflareEnv.mockReset();
});

it("keeps the D1 bucket count and timestamp unchanged on rejection", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-08T00:00:00Z"));
  const { db, sqlite } = createSqliteD1();
  getCloudflareEnv.mockReturnValue({ DB: db });
  const client = "192.0.2.1";
  const readBucket = () => sqlite.prepare('SELECT "attempts", "updatedAt" FROM "RateLimitBucket"').get();

  const admitted = await Promise.all(Array.from({ length: 3 }, () => checkShelfCreationRateLimit(client)));
  expect(admitted.every(({ allowed }) => allowed)).toBe(true);
  const full = readBucket();
  expect(full).toMatchObject({ attempts: 3 });
  vi.setSystemTime(new Date("2026-12-08T00:00:10Z"));
  expect(await checkShelfCreationRateLimit(client)).toEqual({ allowed: false, retryAfterSeconds: 590 });
  expect(readBucket()).toEqual(full);
  vi.setSystemTime(new Date("2026-12-08T00:10:00Z"));
  expect((await checkShelfCreationRateLimit(client)).allowed).toBe(true);
});

it("applies the shared free verification limit to a different client", async () => {
  const { db } = createSqliteD1();
  getCloudflareEnv.mockReturnValue({ DB: db });
  expect((await checkFreeBookVerificationRateLimit("192.0.2.1")).allowed).toBe(true);
  await db.prepare('UPDATE "RateLimitBucket" SET "attempts" = ? WHERE "key" LIKE ?')
    .bind(120, "rate-limit:free:verify:total:all:%").run();

  expect((await checkFreeBookVerificationRateLimit("192.0.2.2")).allowed).toBe(false);
  // The shared verification bucket does not consume the existing book allowance.
  expect((await checkRateLimit("free:book", "192.0.2.2", { limit: 2, windowMs: 86_400_000 })).allowed).toBe(true);
});

it("applies the recovery send budget across distinct recipients and reopens the next window", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-08T00:00:01Z"));
  const { db } = createSqliteD1();
  getCloudflareEnv.mockReturnValue({ DB: db });
  expect(await checkRecoveryEmailSendRateLimit("recipient-a")).toBe(true);
  await db.prepare('UPDATE "RateLimitBucket" SET "attempts" = ? WHERE "key" LIKE ?')
    .bind(30, "rate-limit:book:recover:send:all:%").run();

  expect(await checkRecoveryEmailSendRateLimit("recipient-b")).toBe(false);
  vi.setSystemTime(new Date("2026-12-08T00:01:00Z"));
  expect(await checkRecoveryEmailSendRateLimit("recipient-b")).toBe(true);
});

describe("Worker API rate limiting", () => {
  it("blocks a write at ingress using a stable Cloudflare client bucket", async () => {
    const write = vi.fn().mockResolvedValue({ success: false });
    const read = vi.fn();
    const response = await rejectOverloadedApiRequest(new Request("https://example.test/api/books/free/", {
      method: "POST",
      headers: { "CF-Connecting-IP": "192.0.2.1", "X-Forwarded-For": "192.0.2.2" },
    }), { API_WRITE_LIMITER: { limit: write }, API_READ_LIMITER: { limit: read } });

    expect(response?.status).toBe(429);
    expect(response?.headers.get("Retry-After")).toBe("60");
    expect(response?.headers.get("Cache-Control")).toBe("no-store");
    expect(write).toHaveBeenCalledWith({ key: "books:192.0.2.1" });
    expect(read).not.toHaveBeenCalled();
  });

  it("keeps status reads on the separate read limiter and accepts a normal read", async () => {
    const read = vi.fn().mockResolvedValue({ success: true });
    const write = vi.fn();
    const response = await rejectOverloadedApiRequest(new Request("https://example.test/api/books/book-id/status"), {
      API_READ_LIMITER: { limit: read }, API_WRITE_LIMITER: { limit: write },
    });
    expect(response).toBeNull();
    expect(read).toHaveBeenCalledWith({ key: "books:unknown" });
    expect(write).not.toHaveBeenCalled();
  });

  it("leaves Stripe deliveries and the LP outside the customer buckets", async () => {
    expect(await rejectOverloadedApiRequest(new Request("https://example.test/api/webhooks/stripe", { method: "POST" }), {})).toBeNull();
    expect(await rejectOverloadedApiRequest(new Request("https://example.test/"), {})).toBeNull();
  });

  it("fails closed for protected APIs when the binding is unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await rejectOverloadedApiRequest(new Request("https://example.test/api/interviews", { method: "POST" }), {});
    expect(response?.status).toBe(503);
    expect(response?.headers.get("Retry-After")).toBe("60");
  });
});
