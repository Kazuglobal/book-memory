import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  runRefundSweep: vi.fn(),
}));

vi.mock("@/lib/refundSweep", () => ({
  runRefundSweep: mocks.runRefundSweep,
}));

const ORIGINAL_ENV = { ...process.env };

describe("GET/POST /api/cron/refund-sweep", () => {
  beforeEach(() => {
    mocks.runRefundSweep.mockResolvedValue({
      scanned: 0,
      refunded: 0,
      stillFailed: 0,
      manualRequired: 0,
    });
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("rejects requests without the CRON_SECRET bearer token", async () => {
    process.env.CRON_SECRET = "super-secret";
    const { GET } = await import("@/app/api/cron/refund-sweep/route");

    const response = await GET(new Request("http://localhost/api/cron/refund-sweep"));

    expect(response.status).toBe(401);
    expect(mocks.runRefundSweep).not.toHaveBeenCalled();
  });

  it("rejects requests with a wrong bearer token", async () => {
    process.env.CRON_SECRET = "super-secret";
    const { GET } = await import("@/app/api/cron/refund-sweep/route");

    const response = await GET(
      new Request("http://localhost/api/cron/refund-sweep", {
        headers: { authorization: "Bearer wrong" },
      })
    );

    expect(response.status).toBe(401);
    expect(mocks.runRefundSweep).not.toHaveBeenCalled();
  });

  it("runs the sweep with a valid bearer token", async () => {
    process.env.CRON_SECRET = "super-secret";
    const { GET } = await import("@/app/api/cron/refund-sweep/route");

    const response = await GET(
      new Request("http://localhost/api/cron/refund-sweep", {
        headers: { authorization: "Bearer super-secret" },
      })
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(mocks.runRefundSweep).toHaveBeenCalledTimes(1);
  });

  it("fails closed (401) in production when CRON_SECRET is unset", async () => {
    delete process.env.CRON_SECRET;
    process.env.VERCEL_ENV = "production";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("@/app/api/cron/refund-sweep/route");

    const response = await GET(new Request("http://localhost/api/cron/refund-sweep"));

    expect(response.status).toBe(401);
    expect(mocks.runRefundSweep).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][cron_misconfigured]")
    );
    errorSpy.mockRestore();
  });
});
