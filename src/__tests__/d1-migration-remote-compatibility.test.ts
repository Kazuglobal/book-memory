import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("D1 remote migration compatibility", () => {
  it("uses trigger guards without nested CASE blocks", async () => {
    const migration = await readFile(
      path.resolve("migrations/0001_cloudflare_d1_baseline.sql"),
      "utf8"
    );

    expect(migration).not.toMatch(/SELECT\s+CASE\s+WHEN\s+changes\(\)/i);
    expect(migration.match(/SELECT\s+RAISE\(ABORT,[^)]+\)\s+WHERE\s+changes\(\)\s*<>\s*1/gi)).toHaveLength(2);
  });

  it("defines additive 3-state Payment.refundReviewStatus migration and index (RR3-05)", async () => {
    const migration = await readFile(
      path.resolve("migrations/0005_payment_refund_review.sql"),
      "utf8"
    );

    expect(migration).toMatch(
      /ALTER TABLE "Payment" ADD COLUMN "refundReviewStatus" TEXT NOT NULL DEFAULT 'none';/
    );
    expect(migration).toMatch(
      /CREATE INDEX "Payment_refundReviewStatus_status_idx" ON "Payment"\("refundReviewStatus", "status"\);/
    );
  });
});
