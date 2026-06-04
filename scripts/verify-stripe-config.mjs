#!/usr/bin/env node

import nextEnv from "@next/env";
import Stripe from "stripe";

const { loadEnvConfig } = nextEnv;

const STRIPE_API_VERSION = "2026-03-25.dahlia";

const expectedPrices = {
  light: {
    env: "STRIPE_PRICE_LIGHT",
    amount: 1280,
    currency: "jpy",
  },
  standard: {
    env: "STRIPE_PRICE_STANDARD",
    amount: 2480,
    currency: "jpy",
  },
  premium: {
    env: "STRIPE_PRICE_PREMIUM",
    amount: 3980,
    currency: "jpy",
  },
};

const args = new Set(process.argv.slice(2));

function printHelp() {
  console.log(`Usage: npm run stripe:verify -- [--live|--test] [--local-config-only]

Validates Stripe environment variables and, unless --local-config-only is used,
retrieves configured Stripe prices to confirm mode, currency, amount, and active state.

Options:
  --live               Require a live Stripe key and live prices.
  --test               Require a test Stripe key and test prices.
  --local-config-only  Validate local env shape without calling Stripe.
  --help              Show this help message.`);
}

if (args.has("--help")) {
  printHelp();
  process.exit(0);
}

if (args.has("--live") && args.has("--test")) {
  console.error("Choose only one of --live or --test.");
  process.exit(1);
}

loadEnvConfig(process.cwd());

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
}

function pass(message) {
  console.log(`OK   ${message}`);
}

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    fail(`Missing ${name}`);
    return "";
  }
  return value;
}

function getKeyMode(secretKey) {
  if (/^(sk|rk)_live_/.test(secretKey)) return "live";
  if (/^(sk|rk)_test_/.test(secretKey)) return "test";
  return "unknown";
}

function validateLocalConfig() {
  const secretKey = requireEnv("STRIPE_SECRET_KEY");
  const keyMode = getKeyMode(secretKey);

  if (keyMode === "unknown") {
    fail("STRIPE_SECRET_KEY must start with sk_live_, rk_live_, sk_test_, or rk_test_");
  } else {
    pass(`Stripe key mode: ${keyMode}`);
  }

  if (args.has("--live") && keyMode !== "live") {
    fail("--live requires STRIPE_SECRET_KEY to be sk_live_ or rk_live_");
  }

  if (args.has("--test") && keyMode !== "test") {
    fail("--test requires STRIPE_SECRET_KEY to be sk_test_ or rk_test_");
  }

  for (const [plan, config] of Object.entries(expectedPrices)) {
    const priceId = requireEnv(config.env);
    if (!priceId.startsWith("price_")) {
      fail(`${config.env} for ${plan} must start with price_`);
    } else {
      pass(`${config.env} is configured`);
    }
  }

  const webhookSecret = requireEnv("STRIPE_WEBHOOK_SECRET");
  if (!webhookSecret.startsWith("whsec_")) {
    fail("STRIPE_WEBHOOK_SECRET must start with whsec_");
  } else {
    pass("STRIPE_WEBHOOK_SECRET is configured");
  }

  return { secretKey, keyMode };
}

function requirePriceField(condition, message) {
  if (!condition) {
    fail(message);
    return false;
  }
  pass(message);
  return true;
}

async function verifyRemotePrices(secretKey, keyMode) {
  const stripe = new Stripe(secretKey, {
    apiVersion: STRIPE_API_VERSION,
    maxNetworkRetries: 2,
    typescript: true,
  });

  for (const [plan, config] of Object.entries(expectedPrices)) {
    const priceId = process.env[config.env].trim();
    console.log(`\nChecking ${plan} (${config.env})`);

    const price = await stripe.prices.retrieve(priceId);
    const expectedLivemode = keyMode === "live";

    requirePriceField(price.active === true, `${priceId} is active`);
    requirePriceField(price.currency === config.currency, `${priceId} currency is ${config.currency}`);
    requirePriceField(price.unit_amount === config.amount, `${priceId} amount is ${config.amount}`);
    requirePriceField(price.livemode === expectedLivemode, `${priceId} mode matches ${keyMode} key`);
    requirePriceField(price.type === "one_time", `${priceId} is a one-time price`);
  }
}

const { secretKey, keyMode } = validateLocalConfig();

if (!args.has("--local-config-only") && process.exitCode !== 1) {
  await verifyRemotePrices(secretKey, keyMode);
}

if (process.exitCode === 1) {
  console.error("\nStripe configuration verification failed.");
  process.exit(1);
}

console.log("\nStripe configuration verification passed.");
