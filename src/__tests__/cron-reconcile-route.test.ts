import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  runStripeReconciliation: vi.fn(),
}));

vi.mock("@/lib/stripeReconcile", () => ({
  runStripeReconciliation: mocks.runStripeReconciliation,
}));

const ORIGINAL_ENV = { ...process.env };

describe("GET /api/cron/stripe-reconcile", () => {
  beforeEach(() => {
    mocks.runStripeReconciliation.mockResolvedValue({
      scanned: 0,
      healed: 0,
      mismatches: 0,
      errors: 0,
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
    const { GET } = await import("@/app/api/cron/stripe-reconcile/route");

    const response = await GET(new Request("http://localhost/api/cron/stripe-reconcile"));

    expect(response.status).toBe(401);
    expect(mocks.runStripeReconciliation).not.toHaveBeenCalled();
  });

  it("runs reconciliation with a valid bearer token", async () => {
    process.env.CRON_SECRET = "super-secret";
    const { GET } = await import("@/app/api/cron/stripe-reconcile/route");

    const response = await GET(
      new Request("http://localhost/api/cron/stripe-reconcile", {
        headers: { authorization: "Bearer super-secret" },
      })
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(mocks.runStripeReconciliation).toHaveBeenCalledTimes(1);
  });
});
