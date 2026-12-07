#!/usr/bin/env node

import nextEnv from "@next/env";
import { readStripePriceConfig, verifyStripePrices } from "./lib/stripe-price-verification.mjs";

const args = new Set(process.argv.slice(2));

if (args.has("--help")) {
  console.log(`Usage: npm run stripe:verify -- [--live|--test] [--local-config-only]

Validates Stripe environment variables and, unless --local-config-only is used,
retrieves configured Stripe prices to confirm mode, currency, amount, and active state.

Options:
  --live               Require a live Stripe key and live prices.
  --test               Require a test Stripe key and test prices.
  --local-config-only  Validate local env shape without calling Stripe.
  --help               Show this help message.`);
  process.exit(0);
}

try {
  if (args.has("--live") && args.has("--test")) {
    throw new Error("Choose only one of --live or --test.");
  }

  nextEnv.loadEnvConfig(process.cwd());
  const expectedMode = args.has("--live") ? "live" : args.has("--test") ? "test" : undefined;
  const config = readStripePriceConfig(process.env, expectedMode);
  if (!process.env.STRIPE_WEBHOOK_SECRET?.trim().startsWith("whsec_")) {
    throw new Error("STRIPE_WEBHOOK_SECRET must start with whsec_");
  }
  if (!args.has("--local-config-only")) {
    await verifyStripePrices(config, {
      requireInclusiveTax: process.env.STRIPE_TAX_MODE?.trim().toLowerCase() === "automatic",
    });
  }
  console.log(`OK   Stripe ${config.keyMode}-mode configuration verification passed`);
} catch (error) {
  console.error(`FAIL ${error.message}`);
  process.exitCode = 1;
}
