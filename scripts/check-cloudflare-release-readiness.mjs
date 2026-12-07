#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  expectedReleaseResources,
  manualProductionEmailChecks,
  missingRemoteSecrets,
  parseWranglerConfig,
  validateProductionEmailCutoverEvidence,
  validateReleaseConfig,
} from "./lib/cloudflare-release-readiness.mjs";
import {
  assertAuthenticatedAccount,
  assertD1DatabaseIdentity,
  assertR2BucketIdentity,
} from "./lib/cloudflare-evidence.mjs";
import { parseCliArgs } from "./lib/cloudflare-migration.mjs";
import { assertNoPrivateAssets } from "./lib/private-assets.mjs";
import { readStripePriceConfig, verifyStripePrices } from "./lib/stripe-price-verification.mjs";

assertNoPrivateAssets(path.resolve("public"));
assertNoPrivateAssets(path.resolve(".open-next/assets"));

const args = parseCliArgs(process.argv.slice(2));
const tier = args.tier;
if (tier !== "staging" && tier !== "production") {
  throw new Error(
    "Usage: node scripts/check-cloudflare-release-readiness.mjs --tier staging|production [--domain <https-host>] [--account-id <id>] [--evidence-file <path>] [--local-only]"
  );
}

const configPath = path.resolve("wrangler.jsonc");
const config = parseWranglerConfig(await readFile(configPath, "utf8"));
const staticErrors = validateReleaseConfig(config, tier, { domain: args.domain });
if (staticErrors.length > 0) {
  for (const error of staticErrors) console.error(`FAIL ${error}`);
  process.exit(1);
}
console.log(`OK   ${tier} wrangler configuration is release-shaped`);

const environment = config.env[tier];
const manualEmailGates = manualProductionEmailChecks(tier, {
  emailDriver: environment.vars?.EMAIL_DRIVER,
  domain: args.domain,
});

if (args["local-only"] === true) {
  for (const gate of manualEmailGates) {
    console.log(`MANUAL GATE ${gate}`);
  }
  console.log("OK   local-only release preflight passed");
  process.exit(0);
}

if (tier === "production") {
  // The release runner must receive the production values explicitly. Local
  // development env files and Wrangler's list of secret names cannot confirm them.
  const stripeConfig = readStripePriceConfig(process.env, "live");
  await verifyStripePrices(stripeConfig, {
    requireInclusiveTax: environment.vars?.STRIPE_TAX_MODE === "automatic",
  });
  console.log("OK   supplied production Stripe prices match the three fixed JPY plans");
}

const d1 = environment.d1_databases.find((binding) => binding.binding === "DB");
const r2 = environment.r2_buckets.find((binding) => binding.binding === "BOOK_ASSETS");
const expected = expectedReleaseResources(tier);
const wranglerScript = path.resolve("node_modules/wrangler/bin/wrangler.js");
const commandEnvironment = { ...process.env };
if (typeof args["account-id"] === "string") {
  commandEnvironment.CLOUDFLARE_ACCOUNT_ID = args["account-id"].trim();
}

function runJson(commandArgs, label) {
  const result = spawnSync(process.execPath, [wranglerScript, ...commandArgs], {
    cwd: process.cwd(),
    env: commandEnvironment,
    encoding: "utf8",
    windowsHide: true,
    shell: false,
  });
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error?.message || "").trim();
    throw new Error(`${label} failed: ${detail || "unknown Wrangler error"}`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`${label} did not return JSON`);
  }
}

function runText(commandArgs, label) {
  const result = spawnSync(process.execPath, [wranglerScript, ...commandArgs], {
    cwd: process.cwd(),
    env: commandEnvironment,
    encoding: "utf8",
    windowsHide: true,
    shell: false,
  });
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error?.message || "").trim();
    throw new Error(`${label} failed: ${detail || "unknown Wrangler error"}`);
  }
  return `${result.stdout || ""}\n${result.stderr || ""}`.replace(
    // Wrangler may colorize output even when invoked from another Node process.
    /\u001b\[[0-?]*[ -\/]*[@-~]/g,
    ""
  );
}

const whoami = runJson(["whoami", "--json"], "Wrangler authentication");
const accountId =
  typeof args["account-id"] === "string" && args["account-id"].trim()
    ? args["account-id"].trim()
    : typeof process.env.CLOUDFLARE_ACCOUNT_ID === "string" &&
        process.env.CLOUDFLARE_ACCOUNT_ID.trim()
      ? process.env.CLOUDFLARE_ACCOUNT_ID.trim()
      : Array.isArray(whoami.accounts) && whoami.accounts.length === 1
        ? String(whoami.accounts[0].id)
        : "";
if (!accountId) {
  throw new Error(
    "Pass --account-id or set CLOUDFLARE_ACCOUNT_ID when Wrangler can access zero or multiple Cloudflare accounts"
  );
}
assertAuthenticatedAccount(whoami, accountId);
console.log(`OK   authenticated Cloudflare account ${accountId}`);

const d1Info = runJson(
  ["d1", "info", expected.databaseName, "--env", tier, "--json"],
  "D1 identity"
);
assertD1DatabaseIdentity(d1Info, {
  databaseId: d1.database_id,
  databaseName: expected.databaseName,
});
console.log(`OK   D1 identity ${expected.databaseName} (${d1.database_id})`);

const r2Info = runJson(
  ["r2", "bucket", "info", expected.bucketName, "--env", tier, "--json"],
  "R2 identity"
);
assertR2BucketIdentity(r2Info, expected.bucketName);
console.log(`OK   R2 identity ${expected.bucketName}`);

const secretList = runJson(
  ["secret", "list", "--env", tier, "--format", "json"],
  "Worker secret list"
);
const missingSecrets = missingRemoteSecrets(secretList, tier, {
  emailDriver: environment.vars?.EMAIL_DRIVER,
});
if (missingSecrets.length > 0) {
  throw new Error(`Missing ${tier} Worker secrets: ${missingSecrets.join(", ")}`);
}
console.log(`OK   all ${tier} Worker secret names are registered`);

const migrationOutput = runText(
  ["d1", "migrations", "list", expected.databaseName, "--env", tier, "--remote"],
  "Remote D1 migration list"
);
if (!migrationOutput.includes("No migrations to apply!")) {
  throw new Error(
    `Remote D1 has pending migrations or returned an unknown status: ${migrationOutput.trim()}`
  );
}
console.log("OK   remote D1 has no reported pending migrations");

if (manualEmailGates.length > 0) {
  const evidencePath = path.resolve(
    typeof args["evidence-file"] === "string" && args["evidence-file"].trim()
      ? args["evidence-file"].trim()
      : "docs/operations/external-release-evidence.md"
  );
  const evidenceMarkdown = await readFile(evidencePath, "utf8");
  const emailCutoverErrors = validateProductionEmailCutoverEvidence(evidenceMarkdown, tier, {
    emailDriver: environment.vars?.EMAIL_DRIVER,
    domain: args.domain,
  });
  if (emailCutoverErrors.length > 0) {
    for (const gate of manualEmailGates) {
      console.error(`REQUIRED ${gate}`);
    }
    throw new Error(
      `Production Cloudflare Email Service cutover gate is not satisfied (${evidencePath}):\n- ${emailCutoverErrors.join("\n- ")}`
    );
  }
  console.log(
    "OK   production Cloudflare Email Service cutover evidence verified (Workers Paid, sending domain, unverified external recipient)"
  );
}

console.log(`RELEASE PREFLIGHT OK tier=${tier} accountId=${accountId}`);
