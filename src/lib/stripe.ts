import Stripe from "stripe";
import {
  getStripePrices as getValidatedStripePrices,
  getStripeSecretKey,
  getStripeWebhookSecret as getValidatedStripeWebhookSecret,
} from "./appConfig";

export const STRIPE_API_VERSION = "2026-03-25.dahlia";

let stripeClient: Stripe | null = null;

export function getStripe(): Stripe {
  if (!stripeClient) {
    stripeClient = new Stripe(getStripeSecretKey(), {
      apiVersion: STRIPE_API_VERSION,
      maxNetworkRetries: 2,
      typescript: true,
      // Next/OpenNext can resolve Stripe's Node entrypoint even in a Worker
      // bundle. Force its platform-neutral Fetch client so checkout requests
      // use workerd's global fetch instead of the unavailable Node HTTP stack.
      httpClient: Stripe.createFetchHttpClient(),
    });
  }

  return stripeClient;
}

export const getStripePrices = getValidatedStripePrices;
export const getStripeWebhookSecret = getValidatedStripeWebhookSecret;
