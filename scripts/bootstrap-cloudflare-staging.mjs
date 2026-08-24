#!/usr/bin/env node

import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseEnv } from "node:util";
import { buildStagingSecretPayload } from "./lib/cloudflare-release-readiness.mjs";
import { parseCliArgs } from "./lib/cloudflare-migration.mjs";

const args = parseCliArgs(process.argv.slice(2));
const baseUrl = typeof args["base-url"] === "string" ? args["base-url"] : "";
const monitoringOwner =
  typeof args["monitoring-owner"] === "string" ? args["monitoring-owner"] : undefined;
if (!baseUrl) {
  throw new Error(
    "Usage: node scripts/bootstrap-cloudflare-staging.mjs --base-url https://omoide-ehon-staging.<account>.workers.dev [--monitoring-owner <owner>] [--check-only]"
  );
}

const projectRoot = process.cwd();
const source = parseEnv(await readFile(path.join(projectRoot, ".env.local"), "utf8"));
const secretPayload = buildStagingSecretPayload(source, {
  baseUrl,
  monitoringOwner,
  randomSecret: () => randomBytes(48).toString("base64url"),
});

console.log(`OK   validated ${Object.keys(secretPayload).length} staging secret names`);
console.log(`OK   staging origin ${secretPayload.NEXT_PUBLIC_BASE_URL}`);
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

function run(commandArgs, label, options = {}) {
  const result = spawnSync(nodeExecutable, commandArgs, {
    cwd: projectRoot,
    env: options.env ?? process.env,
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

const existingSecrets = spawnSync(
  nodeExecutable,
  [wranglerScript, "secret", "list", "--env", "staging", "--format", "json"],
  {
    cwd: projectRoot,
    env: process.env,
    encoding: "utf8",
    windowsHide: true,
    shell: false,
  }
);
if (existingSecrets.status === 0) {
  const payload = JSON.parse(existingSecrets.stdout);
  if (Array.isArray(payload) && payload.length > 0) {
    throw new Error(
      "staging Worker already has secrets; refusing to rotate ownership secrets during bootstrap"
    );
  }
} else {
  const detail = String(existingSecrets.stderr || existingSecrets.stdout || "");
  if (!/Worker .* not found/i.test(detail)) {
    throw new Error(`could not verify staging Worker bootstrap state: ${detail.trim()}`);
  }
}

const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "omoide-ehon-staging-"));
const secretFile = path.join(temporaryDirectory, "secrets.json");
try {
  await writeFile(secretFile, JSON.stringify(secretPayload), { encoding: "utf8", mode: 0o600 });
  const buildEnvironment = {
    ...process.env,
    NEXT_PUBLIC_BASE_URL: secretPayload.NEXT_PUBLIC_BASE_URL,
    NEXT_PUBLIC_SITE_URL: secretPayload.NEXT_PUBLIC_SITE_URL,
  };
  run([openNextScript, "build", "--env=staging"], "OpenNext staging build", {
    env: buildEnvironment,
  });
  run(
    [
      openNextScript,
      "deploy",
      "--env=staging",
      "--",
      "--keep-vars",
      "--secrets-file",
      secretFile,
    ],
    "Cloudflare staging bootstrap deploy",
    { env: buildEnvironment }
  );
  console.log("STAGING BOOTSTRAP DEPLOY OK");
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
