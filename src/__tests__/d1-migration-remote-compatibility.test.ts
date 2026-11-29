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

  it("defines the additive PendingAssetDeletion retry queue table with idempotent guards", async () => {
    const migration = await readFile(
      path.resolve("migrations/0006_pending_asset_deletion.sql"),
      "utf8"
    );

    expect(migration).toMatch(/CREATE TABLE IF NOT EXISTS "PendingAssetDeletion"/);
    expect(migration).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "PendingAssetDeletion_kind_target_key"/
    );
    expect(migration).toMatch(
      /CREATE INDEX IF NOT EXISTS "PendingAssetDeletion_updatedAt_idx"/
    );
  });
});
