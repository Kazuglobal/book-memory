import "server-only";

export interface LegalDisclosure {
  sellerName: string;
  operatorName: string;
  address: string;
  contactEmail: string;
  addressNote?: string;
  phoneNote?: string;
}

type StripePrices = {
  light: string;
  standard: string;
  premium: string;
};

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function getLegalDisclosure(): LegalDisclosure {
  return {
    sellerName: requireEnv("LEGAL_SELLER_NAME"),
    operatorName: requireEnv("LEGAL_OPERATOR_NAME"),
    address: requireEnv("LEGAL_ADDRESS"),
    contactEmail: requireEnv("LEGAL_CONTACT_EMAIL"),
    addressNote: optionalEnv("LEGAL_ADDRESS_NOTE"),
    phoneNote: optionalEnv("LEGAL_PHONE_NOTE"),
  };
}

export function getStripeSecretKey(): string {
  return requireEnv("STRIPE_SECRET_KEY");
}

export function getStripePrices(): StripePrices {
  return {
    light: requireEnv("STRIPE_PRICE_LIGHT"),
    standard: requireEnv("STRIPE_PRICE_STANDARD"),
    premium: requireEnv("STRIPE_PRICE_PREMIUM"),
  };
}

export function getStripeWebhookSecret(): string {
  return requireEnv("STRIPE_WEBHOOK_SECRET");
}

export function getBaseUrl(): string {
  return process.env.NEXT_PUBLIC_BASE_URL?.trim() || "http://localhost:3000";
}
