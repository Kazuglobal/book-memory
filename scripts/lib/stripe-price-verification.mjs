import Stripe from "stripe";

const STRIPE_API_VERSION = "2026-03-25.dahlia";
export const FIXED_STRIPE_PRICES = {
  light: { env: "STRIPE_PRICE_LIGHT", amount: 680 },
  standard: { env: "STRIPE_PRICE_STANDARD", amount: 980 },
  premium: { env: "STRIPE_PRICE_PREMIUM", amount: 1480 },
};

export function readStripePriceConfig(env, expectedMode) {
  const secretKey = env.STRIPE_SECRET_KEY?.trim() ?? "";
  const keyMode = secretKey.match(/^(?:sk|rk)_(live|test)_/)?.[1];
  if (!keyMode || (expectedMode && keyMode !== expectedMode)) {
    const hint = expectedMode ? `a ${expectedMode}-mode` : "a live- or test-mode";
    throw new Error(`STRIPE_SECRET_KEY must be configured with ${hint} Stripe key`);
  }

  const prices = Object.values(FIXED_STRIPE_PRICES).map((config) => {
    const priceId = env[config.env]?.trim() ?? "";
    if (!priceId.startsWith("price_")) {
      throw new Error(`${config.env} must be configured with a Stripe Price ID`);
    }
    return { ...config, priceId };
  });
  return { secretKey, keyMode, prices };
}

export async function verifyStripePrices({ secretKey, keyMode, prices }, { requireInclusiveTax = false } = {}) {
  const stripe = new Stripe(secretKey, { apiVersion: STRIPE_API_VERSION, maxNetworkRetries: 2 });
  for (const { env, priceId, amount } of prices) {
    let price;
    try {
      price = await stripe.prices.retrieve(priceId);
    } catch {
      throw new Error(`Could not retrieve ${env} from Stripe using the configured ${keyMode}-mode key`);
    }
    if (
      price.active !== true ||
      price.livemode !== (keyMode === "live") ||
      price.currency !== "jpy" ||
      price.unit_amount !== amount ||
      price.type !== "one_time"
    ) {
      throw new Error(`${env} must be an active ${keyMode}-mode one-time price of ${amount} JPY`);
    }
    if (requireInclusiveTax && price.tax_behavior !== "inclusive") {
      throw new Error(`${env} must have inclusive tax behavior when Stripe Tax is enabled`);
    }
  }
}
