import Stripe from "stripe";
import {
  getStripePrices as getValidatedStripePrices,
  getStripeSecretKey,
  getStripeWebhookSecret as getValidatedStripeWebhookSecret,
} from "./appConfig";

let stripeClient: Stripe | null = null;

export function getStripe(): Stripe {
  if (!stripeClient) {
    stripeClient = new Stripe(getStripeSecretKey());
  }

  return stripeClient;
}

export const getStripePrices = getValidatedStripePrices;
export const getStripeWebhookSecret = getValidatedStripeWebhookSecret;
