#!/usr/bin/env node

/**
 * Pre-cutover migration for SUX-07 SHA-256 checkout claim verifiers.
 *
 * Converts any active legacy plaintext Payment.ownerClaimToken values into
 * sha256:<hex> verifiers (and clears expired/terminal rows to NULL) using
 * optimistic CAS guards (WHERE id = ? AND ownerClaimToken = ?), so buyers
 * holding an existing ehon_checkout_claim_<sessionId> cookie can still claim
 * their book seamlessly after deploying the hash-only verifier check.
 *
 * Zero-gap cutover procedure:
 *   1. Run before deploying the new Worker (e.g. npm run db:migrate-claim-tokens:production).
 *   2. Deploy the new Worker.
 *   3. Re-run once immediately after deploy (idempotent) to hash any payment
 *      created in the brief rolling cutover window.
 *
 * Usage:
 *   node scripts/migrate-legacy-claim-tokens.mjs --env staging|production --remote [--dry-run] [--verify-only]
 *   node scripts/migrate-legacy-claim-tokens.mjs --local [--dry-run] [--verify-only]
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseCliArgs } from "./lib/cloudflare-migration.mjs";
import {
  buildLegacyClaimTokenSqlStatements,
  COUNT_REMAINING_LEGACY_TOKENS_SQL,
  planLegacyClaimTokenMigration,
  SELECT_LEGACY_CLAIM_TOKEN_ROWS_SQL,
} from "./lib/migrate-legacy-claim-tokens.mjs";

const DB_NAMES = {
  local: "omoide-ehon-db",
  staging: "omoide-ehon-staging-db",
  production: "omoide-ehon-production-db",
};

const args = parseCliArgs(process.argv.slice(2));
const isLocal = args.local === true;
const isRemote = args.remote === true;
const dryRun = args["dry-run"] === true;
const verifyOnly = args["verify-only"] === true;
const tier = typeof args.env === "string" ? args.env.trim() : "";

if (!isLocal && !isRemote) {
  throw new Error(
    "Specify either --local or --env staging|production --remote"
  );
}
if (isLocal && isRemote) {
  throw new Error("Pass only one of --local or --remote");
}
if (isRemote && tier !== "staging" && tier !== "production") {
  throw new Error("--remote requires --env staging or --env production");
}

const dbName = isLocal ? DB_NAMES.local : DB_NAMES[tier];
const wranglerScript = path.resolve("node_modules/wrangler/bin/wrangler.js");
const targetArgs = isLocal ? ["--local"] : ["--env", tier, "--remote"];

function runWranglerJson(commandArgs, label) {
  const result = spawnSync(process.execPath, [wranglerScript, ...commandArgs], {
    cwd: process.cwd(),
    env: process.env,
    encoding: "utf8",
    windowsHide: true,
    shell: false,
  });
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error?.message || "").trim();
    throw new Error(`${label} failed: ${detail || "unknown Wrangler error"}`);
  }
  const parsed = JSON.parse(result.stdout);
  return Array.isArray(parsed) ? parsed[0]?.results ?? [] : parsed?.results ?? [];
}

function querySql(sql, label) {
  return runWranglerJson(
    ["d1", "execute", dbName, ...targetArgs, "--json", "--command", sql],
    label
  );
}

const rows = querySql(SELECT_LEGACY_CLAIM_TOKEN_ROWS_SQL, "Select legacy claim tokens");
const plan = planLegacyClaimTokenMigration(rows);

console.log(
  `SCAN db=${dbName} legacyRows=${rows.length} toHash=${plan.toHash.length} toClear=${plan.toClear.length}`
);

if (verifyOnly) {
  if (rows.length > 0) {
    console.error(
      `FAIL ${rows.length} Payment row(s) still contain legacy unhashed ownerClaimToken values`
    );
    process.exit(1);
  }
  console.log("OK   zero legacy unhashed ownerClaimToken rows remain");
  process.exit(0);
}

if (dryRun) {
  console.log("OK   dry-run complete (no rows modified)");
  process.exit(0);
}

const statements = buildLegacyClaimTokenSqlStatements(plan);
if (statements.length > 0) {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "claim-token-migrate-"));
  const sqlFile = path.join(tempDir, "migrate.sql");
  try {
    // Write statements to a temporary file rather than CLI arguments so raw
    // legacy tokens never appear in process listings or shell logs.
    await writeFile(sqlFile, `${statements.join("\n")}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    runWranglerJson(
      ["d1", "execute", dbName, ...targetArgs, "--json", "--file", sqlFile],
      "Apply legacy claim token migration"
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

const remainingRows = querySql(
  COUNT_REMAINING_LEGACY_TOKENS_SQL,
  "Verify remaining legacy claim tokens"
);
const remaining = Number(remainingRows[0]?.remaining ?? 0);
if (remaining > 0) {
  console.error(
    `FAIL ${remaining} legacy unhashed ownerClaimToken row(s) still remain; re-run migration`
  );
  process.exit(1);
}

console.log(
  `OK   migrated legacy claim tokens (hashed=${plan.toHash.length}, cleared=${plan.toClear.length}, remaining=0)`
);
