// Codex review (2026-12-06): a slot claimed at 23:59 UTC and released after
// midnight must give back the day it was claimed on, never the next day's.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteD1, type SqliteD1 } from "@/test-utils/sqliteD1";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY = 20_000; // any UTC day number
const justBeforeMidnight = new Date(DAY * DAY_MS + DAY_MS - 30_000); // 23:59:30 UTC
const justAfterMidnight = new Date((DAY + 1) * DAY_MS + 30_000); // 00:00:30 UTC next day

const mocks = vi.hoisted(() => ({ getD1: vi.fn() }));
vi.mock("@/lib/cloudflare", () => ({ getD1: mocks.getD1 }));

async function loadQuota() {
  const quota = await import("@/lib/geminiQuota");
  quota.resetGeminiQuotaForTests();
  return quota;
}

describe("free-book daily quota across UTC midnight", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubEnv("FREE_BOOK_DAILY_LIMIT", "1");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("in memory: releasing yesterday's slot leaves today's full counter alone", async () => {
    mocks.getD1.mockReturnValue(null);
    const quota = await loadQuota();

    vi.setSystemTime(justBeforeMidnight);
    const yesterdaySlot = await quota.consumeFreeBookDailyQuota();

    vi.setSystemTime(justAfterMidnight);
    await quota.consumeFreeBookDailyQuota(); // today's only slot
    expect(await quota.hasFreeBookDailyQuota()).toBe(false);

    // Generation for the 23:59 claim fails after midnight.
    await quota.releaseFreeBookDailyQuota(yesterdaySlot);

    expect(await quota.hasFreeBookDailyQuota()).toBe(false);
  });

  describe("on D1", () => {
    let d1: SqliteD1;
    const used = (dayId: number) =>
      (d1.sqlite.prepare('SELECT "used" FROM "FreeBookDailyQuota" WHERE "dayId" = ?').get(dayId) as
        | { used: number }
        | undefined)?.used ?? 0;

    beforeEach(() => {
      d1 = createSqliteD1();
      mocks.getD1.mockReturnValue(d1.db);
    });

    it("gives back the day the slot was claimed on, not the day it was released", async () => {
      const quota = await loadQuota();

      vi.setSystemTime(justBeforeMidnight);
      const yesterdaySlot = await quota.consumeFreeBookDailyQuota();
      vi.setSystemTime(justAfterMidnight);
      await quota.consumeFreeBookDailyQuota();
      expect([used(DAY), used(DAY + 1)]).toEqual([1, 1]);

      await quota.releaseFreeBookDailyQuota(yesterdaySlot);

      expect([used(DAY), used(DAY + 1)]).toEqual([0, 1]);
    });

    it("still gives a same-day slot back", async () => {
      const quota = await loadQuota();

      vi.setSystemTime(justBeforeMidnight);
      const slot = await quota.consumeFreeBookDailyQuota();
      await quota.releaseFreeBookDailyQuota(slot);

      expect(used(DAY)).toBe(0);
      expect(await quota.hasFreeBookDailyQuota()).toBe(true);
    });
  });
});
