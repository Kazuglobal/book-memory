import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ paymentCount: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: { payment: { count: mocks.paymentCount } },
}));

describe("alertOnRapidShelfPackConsumption", () => {
  afterEach(() => vi.restoreAllMocks());

  it("emits a stable no-PII alert for rapid seat consumption", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentCount.mockResolvedValue(3);
    const { alertOnRapidShelfPackConsumption } = await import("@/lib/shelfPack");

    await alertOnRapidShelfPackConsumption("pack_1", new Date("2026-08-14T00:00:30Z"));

    expect(mocks.paymentCount).toHaveBeenCalledWith({
      where: {
        shelfPackId: "pack_1",
        createdAt: { gte: new Date("2026-08-13T23:59:30.000Z") },
        status: { in: ["pending", "paid"] },
      },
    });
    expect(consoleError).toHaveBeenCalledWith(
      "[ALERT][shelf_pack_rapid_consumption] packId=pack_1 claims=3 windowSeconds=60 action=support_review"
    );
  });

  it("does not alert below the threshold", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentCount.mockResolvedValue(1);
    const { alertOnRapidShelfPackConsumption } = await import("@/lib/shelfPack");

    await alertOnRapidShelfPackConsumption("pack_1", new Date("2026-08-14T00:00:30Z"));

    expect(consoleError).not.toHaveBeenCalled();
  });
});
