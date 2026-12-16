import { jstDay } from "./aiUsage";
import { prisma } from "./prisma";

export type AdminUsagePeriod = 7 | 30 | 90;
type AiUsageRow = {
  provider: string;
  model: string;
  operation: string;
  requests: number;
  succeeded: number;
  failed: number;
};
type AiUsageMetrics = {
  available: boolean;
  startedAt: string | null;
  requests: number;
  succeeded: number;
  failed: number;
  byOperation: AiUsageRow[];
};
export type AdminUsageMetrics = {
  periodDays: AdminUsagePeriod;
  periodStartAt: string;
  asOf: string;
  books: {
    total: number;
    completed: number;
    partial: number;
    generating: number;
    failed: number;
    other: number;
    createdInPeriod: number;
  };
  ai: AiUsageMetrics;
};

function startOfPeriod(periodDays: AdminUsagePeriod, now: Date): { day: string; date: Date } {
  const today = new Date(jstDay(now) + "T00:00:00+09:00");
  const date = new Date(today.getTime() - (periodDays - 1) * 86_400_000);
  return { day: jstDay(date), date };
}

async function readAiMetrics(startDay: string, endDay: string): Promise<AiUsageMetrics> {
  try {
    const [first, groups] = await Promise.all([
      prisma.aiApiDailyUsage.findFirst({
        orderBy: { firstObservedAt: "asc" },
        select: { firstObservedAt: true },
      }),
      prisma.aiApiDailyUsage.groupBy({
        by: ["provider", "model", "operation"],
        where: { day: { gte: startDay, lte: endDay } },
        _sum: { succeeded: true, failed: true },
      }),
    ]);
    const byOperation = groups
      .map((group) => {
        const succeeded = group._sum.succeeded ?? 0;
        const failed = group._sum.failed ?? 0;
        return {
          provider: group.provider,
          model: group.model,
          operation: group.operation,
          requests: succeeded + failed,
          succeeded,
          failed,
        };
      })
      .sort((a, b) =>
        b.requests - a.requests ||
        a.operation.localeCompare(b.operation) ||
        a.provider.localeCompare(b.provider) ||
        a.model.localeCompare(b.model)
      );
    const { succeeded, failed } = byOperation.reduce(
      (total, row) => ({
        succeeded: total.succeeded + row.succeeded,
        failed: total.failed + row.failed,
      }),
      { succeeded: 0, failed: 0 }
    );
    return {
      available: true,
      startedAt: first?.firstObservedAt ?? null,
      requests: succeeded + failed,
      succeeded,
      failed,
      byOperation,
    };
  } catch {
    // Before the telemetry migration (or if D1 is temporarily unavailable),
    // the rest of the dashboard must not interpret missing data as zero use.
    return {
      available: false,
      startedAt: null,
      requests: 0,
      succeeded: 0,
      failed: 0,
      byOperation: [],
    };
  }
}

/** Aggregate data only. Invoke after the server has verified admin access. */
export async function getAdminUsageMetrics(
  periodDays: AdminUsagePeriod = 30,
  now: Date = new Date()
): Promise<AdminUsageMetrics> {
  const period = startOfPeriod(periodDays, now);
  const [bookGroups, createdInPeriod, ai] = await Promise.all([
    prisma.book.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.book.count({ where: { createdAt: { gte: period.date, lte: now } } }),
    readAiMetrics(period.day, jstDay(now)),
  ]);
  const books = {
    total: 0,
    completed: 0,
    partial: 0,
    generating: 0,
    failed: 0,
    other: 0,
    createdInPeriod,
  };
  for (const group of bookGroups) {
    const count = group._count._all;
    books.total += count;
    switch (group.status) {
      case "completed":
      case "partial":
      case "generating":
      case "failed":
        books[group.status] += count;
        break;
      default:
        books.other += count;
    }
  }
  return { periodDays, periodStartAt: period.date.toISOString(), asOf: now.toISOString(), books, ai };
}
