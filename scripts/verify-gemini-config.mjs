#!/usr/bin/env node

import fs from "node:fs";
import nextEnv from "@next/env";
import { GoogleGenAI } from "@google/genai";

const { loadEnvConfig } = nextEnv;

// Keep these in sync with src/lib/geminiClient.ts
const TEXT_MODEL = "gemini-3.1-flash-lite-preview";
const IMAGE_MODEL = "gemini-3.1-flash-image-preview";

const args = new Set(process.argv.slice(2));

function printHelp() {
  console.log(`Usage: npm run gemini:verify -- [--local-only] [--image]

Diagnoses whether picture-book generation failures come from the code or from
the GEMINI_API_KEY itself. By default it loads .env.local, masks the key, then
makes one minimal text generation call and classifies the result.

Options:
  --local-only  Validate the key is present and well-formed without calling Gemini.
  --image       Also probe the image model (${IMAGE_MODEL}).
  --help        Show this help message.`);
}

if (args.has("--help")) {
  printHelp();
  process.exit(0);
}

loadEnvConfig(process.cwd());

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
}

function pass(message) {
  console.log(`OK   ${message}`);
}

function info(message) {
  console.log(`     ${message}`);
}

function maskKey(key) {
  if (key.length <= 8) return "********";
  return `${key.slice(0, 4)}...${key.slice(-4)} (length ${key.length})`;
}

// Read the raw GEMINI_API_KEY line from a dotenv file WITHOUT exposing the
// secret — returns only a short fingerprint (prefix + length) for comparison.
function fingerprintEnvFile(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null; // file missing
  }
  const match = text.match(/^GEMINI_API_KEY=(.*)$/m);
  if (match === null) return { defined: false };
  const value = match[1].trim().replace(/^["']|["']$/g, "");
  return { defined: true, prefix: value.slice(0, 4), length: value.length };
}

// Next.js loads .env.local with higher priority than .env, EXCEPT when
// NODE_ENV=test (.env.local is skipped). A stale key in .env is a common
// cause of "fixed .env.local but still expired" — surface it loudly.
function checkDotenvConsistency() {
  const base = fingerprintEnvFile(".env");
  const local = fingerprintEnvFile(".env.local");

  if (base?.defined && local?.defined) {
    const same = base.prefix === local.prefix && base.length === local.length;
    if (!same) {
      info(
        `.env and .env.local define DIFFERENT GEMINI_API_KEY ` +
          `(.env: ${base.prefix}.../${base.length}, .env.local: ${local.prefix}.../${local.length}).`,
      );
      info("If a stale/expired key lives in .env, the app may use it. Sync or remove the .env line.");
    }
  }
}

function validateLocalConfig() {
  checkDotenvConsistency();
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    fail("GEMINI_API_KEY is not set in the environment / .env.local");
    info("Set GEMINI_API_KEY in omoide-ehon/.env.local and retry.");
    return "";
  }

  pass(`GEMINI_API_KEY is present: ${maskKey(apiKey)}`);

  // Permanent Google AI Studio keys start with "AIza". Short-lived
  // ephemeral tokens start with "AQ." and expire after a short TTL —
  // those produce the recurring "API key expired" failure.
  if (apiKey.startsWith("AQ.")) {
    info('Warning: key starts with "AQ." — this looks like a SHORT-LIVED ephemeral token.');
    info("It will keep expiring (recurring \"API key expired\"). Use a permanent key:");
    info("  https://aistudio.google.com/apikey で AIza... 形式の永続キーを発行して差し替えてください。");
  } else if (!apiKey.startsWith("AIza")) {
    info('Warning: key does not start with "AIza" — confirm it is a Google AI Studio key, not an OAuth/service token.');
  }

  return apiKey;
}

function classifyError(error) {
  const status = error?.status ?? error?.error?.status;
  const code = error?.code ?? error?.error?.code;
  const reason = error?.error?.details?.[0]?.reason;
  const message = String(error?.message ?? error?.error?.message ?? error);

  if (reason === "API_KEY_INVALID" || /API key expired|API_KEY_INVALID|API key not valid/i.test(message)) {
    fail("Gemini rejected the API key (expired or invalid).");
    info("This is NOT a code bug. Renew the key:");
    info("  1. https://aistudio.google.com/apikey で新しいキーを発行");
    info("  2. omoide-ehon/.env.local の GEMINI_API_KEY を差し替え");
    info("  3. dev サーバーを再起動 (npm run dev)");
    return;
  }

  if (status === "PERMISSION_DENIED" || code === 403) {
    fail("Permission denied — the key lacks access to the Generative Language API.");
    info("Google Cloud / AI Studio でこのキーに generativelanguage API が有効か確認してください。");
    return;
  }

  if (status === "NOT_FOUND" || code === 404 || /not found|is not found for API version/i.test(message)) {
    fail(`Model not found — check the model name in src/lib/geminiClient.ts.`);
    info(`Currently using TEXT_MODEL="${TEXT_MODEL}".`);
    return;
  }

  if (status === "RESOURCE_EXHAUSTED" || code === 429) {
    fail("Rate limit / quota exhausted (429). Key is valid; you hit a usage limit.");
    return;
  }

  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network/i.test(message)) {
    fail("Network error reaching generativelanguage.googleapis.com.");
    info("Check connectivity / proxy / firewall, then retry.");
    return;
  }

  fail(`Unexpected error: ${message}`);
  info("Full error object dumped below for debugging.");
  console.error(error);
}

async function probeModel(ai, model, label) {
  console.log(`\nProbing ${label} (${model})`);
  const response = await ai.models.generateContent({
    model,
    contents: [{ parts: [{ text: "ping" }] }],
  });
  const text = response.candidates?.[0]?.content?.parts?.[0]?.text;
  if (text === undefined && label === "text model") {
    fail(`${model} responded but contained no text part.`);
    return;
  }
  pass(`${model} responded successfully.`);
}

const apiKey = validateLocalConfig();

if (process.exitCode !== 1 && !args.has("--local-only")) {
  const ai = new GoogleGenAI({ apiKey });
  try {
    await probeModel(ai, TEXT_MODEL, "text model");
    if (args.has("--image")) {
      await probeModel(ai, IMAGE_MODEL, "image model");
    }
  } catch (error) {
    classifyError(error);
  }
}

if (process.exitCode === 1) {
  console.error("\nGemini configuration verification FAILED.");
  process.exit(1);
}

console.log("\nGemini configuration verification passed. The code and key are working.");
