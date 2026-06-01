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
    });
  }

  return stripeClient;
}

export const getStripePrices = getValidatedStripePrices;
export const getStripeWebhookSecret = getValidatedStripeWebhookSecret;
