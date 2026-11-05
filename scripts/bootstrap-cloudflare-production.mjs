#!/usr/bin/env node

// First production deploy: creates the `omoide-ehon` Worker on the approved
// custom domain together with every required secret, then runs the
// authenticated production preflight. Later releases use `npm run deploy:production`.

import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { spawnSync } from "node:child_process";
import { parseEnv } from "node:util";
import {
  buildProductionSecretPayload,
  expectedReleaseResources,
  parseWranglerConfig,
  validateReleaseConfig,
} from "./lib/cloudflare-release-readiness.mjs";
import { parseCliArgs } from "./lib/cloudflare-migration.mjs";
import { assertNoPrivateAssets } from "./lib/private-assets.mjs";

const USAGE =
  "Usage: node scripts/bootstrap-cloudflare-production.mjs --domain https://omoidana.com --env-file <path> [--account-id <id>] [--monitoring-owner <owner>] [--check-only] [--yes]";

const args = parseCliArgs(process.argv.slice(2));
const domain = typeof args.domain === "string" ? args.domain : "";
const envFile = typeof args["env-file"] === "string" ? args["env-file"] : "";
const monitoringOwner =
  typeof args["monitoring-owner"] === "string" ? args["monitoring-owner"] : undefined;
if (!domain || !envFile) throw new Error(USAGE);

const projectRoot = process.cwd();
const tier = "production";
const expected = expectedReleaseResources(tier);

const config = parseWranglerConfig(await readFile(path.join(projectRoot, "wrangler.jsonc"), "utf8"));
const configErrors = validateReleaseConfig(config, tier, { domain });
if (configErrors.length > 0) {
  for (const error of configErrors) console.error(`FAIL ${error}`);
  process.exit(1);
}
console.log("OK   production wrangler configuration is release-shaped");

const source = parseEnv(await readFile(path.resolve(projectRoot, envFile), "utf8"));
const secretPayload = buildProductionSecretPayload(source, {
  domain,
  monitoringOwner,
  randomSecret: () => randomBytes(48).toString("base64url"),
});
console.log(`OK   validated ${Object.keys(secretPayload).length} production secret names`);
console.log(`OK   production origin ${secretPayload.NEXT_PUBLIC_BASE_URL}`);
if (args["check-only"] === true) {
  console.log("OK   check-only; no Worker or secret was changed");
  process.exit(0);
}

const nodeExecutable = process.execPath;
const wranglerScript = path.join(projectRoot, "node_modules", "wrangler", "bin", "wrangler.js");
const openNextScript = path.join(
  projectRoot,
  "node_modules",
  "@opennextjs",
  "cloudflare",
  "dist",
  "cli",
  "index.js"
);
const commandEnvironment = { ...process.env };
if (typeof args["account-id"] === "string") {
  commandEnvironment.CLOUDFLARE_ACCOUNT_ID = args["account-id"].trim();
}

function run(commandArgs, label, options = {}) {
  const result = spawnSync(nodeExecutable, commandArgs, {
    cwd: projectRoot,
    env: options.env ?? commandEnvironment,
    encoding: "utf8",
    stdio: options.capture ? "pipe" : "inherit",
    windowsHide: true,
    shell: false,
  });
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error?.message || "").trim();
    const error = new Error(`${label} failed${detail ? `: ${detail}` : ""}`);
    error.commandStatus = result.status;
    throw error;
  }
  return result;
}

function stripAnsi(text) {
  return String(text || "").replace(/\u001b\[[0-?]*[ -\/]*[@-~]/g, "");
}

// Refuse to rotate ownership secrets on a Worker that already exists: rotating
// them would orphan every issued book/interview/shelf owner token.
const existingSecrets = spawnSync(
  nodeExecutable,
  [wranglerScript, "secret", "list", "--env", tier, "--format", "json"],
  { cwd: projectRoot, env: commandEnvironment, encoding: "utf8", windowsHide: true, shell: false }
);
if (existingSecrets.status === 0) {
  const payload = JSON.parse(existingSecrets.stdout);
  if (Array.isArray(payload) && payload.length > 0) {
    throw new Error(
      "production Worker already has secrets; refusing to rotate ownership secrets. Use npm run deploy:production for later releases"
    );
  }
} else {
  const detail = stripAnsi(existingSecrets.stderr || existingSecrets.stdout);
  if (!/Worker .* not found/i.test(detail)) {
    throw new Error(`could not verify production Worker bootstrap state: ${detail.trim()}`);
  }
}
console.log(`OK   Worker ${expected.workerName} has no secrets yet (first deploy)`);

const migrations = run(
  [wranglerScript, "d1", "migrations", "list", expected.databaseName, "--env", tier, "--remote"],
  "Remote D1 migration list",
  { capture: true }
);
const migrationOutput = stripAnsi(`${migrations.stdout}\n${migrations.stderr}`);
if (!migrationOutput.includes("No migrations to apply!")) {
  throw new Error(
    `production D1 has pending migrations; run npm run db:migrate:production first: ${migrationOutput.trim()}`
  );
}
console.log("OK   production D1 has no pending migrations");

if (args.yes !== true) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(
    `This deploys the LIVE Worker ${expected.workerName} to ${secretPayload.NEXT_PUBLIC_BASE_URL} with live Stripe keys.\nType the hostname to continue: `
  );
  prompt.close();
  if (answer.trim().toLowerCase() !== new URL(secretPayload.NEXT_PUBLIC_BASE_URL).hostname) {
    console.error("Aborted; nothing was deployed");
    process.exit(1);
  }
}

assertNoPrivateAssets(path.join(projectRoot, "public"));

const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "omoide-ehon-production-"));
const secretFile = path.join(temporaryDirectory, "secrets.json");
try {
  await writeFile(secretFile, JSON.stringify(secretPayload), { encoding: "utf8", mode: 0o600 });
  // NEXT_PUBLIC_* values are inlined at build time, so the build must see them.
  const buildEnvironment = {
    ...commandEnvironment,
    NEXT_PUBLIC_BASE_URL: secretPayload.NEXT_PUBLIC_BASE_URL,
    NEXT_PUBLIC_SITE_URL: secretPayload.NEXT_PUBLIC_SITE_URL,
  };
  run([openNextScript, "build", `--env=${tier}`], "OpenNext production build", {
    env: buildEnvironment,
  });
  assertNoPrivateAssets(path.join(projectRoot, ".open-next", "assets"));
  run(
    [openNextScript, "deploy", `--env=${tier}`, "--", "--keep-vars", "--secrets-file", secretFile],
    "Cloudflare production bootstrap deploy",
    { env: buildEnvironment }
  );
  console.log("PRODUCTION BOOTSTRAP DEPLOY OK");
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}

const preflightArgs = [
  path.join(projectRoot, "scripts", "check-cloudflare-release-readiness.mjs"),
  "--tier",
  tier,
  "--domain",
  secretPayload.NEXT_PUBLIC_BASE_URL,
];
if (typeof args["account-id"] === "string") preflightArgs.push("--account-id", args["account-id"].trim());
run(preflightArgs, "Production release preflight");
console.log(
  `NEXT: smoke-test ${secretPayload.NEXT_PUBLIC_BASE_URL} and record the Worker version in docs/operations/external-release-evidence.md`
);
