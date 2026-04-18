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

function normalizeConfiguredBaseUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "Invalid NEXT_PUBLIC_BASE_URL: expected an absolute http(s) URL"
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(
      "Invalid NEXT_PUBLIC_BASE_URL: expected an absolute http(s) URL"
    );
  }

  if (url.search || url.hash) {
    throw new Error(
      "Invalid NEXT_PUBLIC_BASE_URL: query strings and fragments are not allowed"
    );
  }

  const pathname =
    url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");

  return `${url.origin}${pathname}`;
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

/**
 * Returns the canonical base URL for building absolute URLs (e.g., Stripe redirect URLs).
 *
 * In development (NODE_ENV === "development"), falls back to the request origin
 * (with loopback normalization) or http://localhost:3000 when NEXT_PUBLIC_BASE_URL is unset.
 *
 * In all other environments, NEXT_PUBLIC_BASE_URL is required. If it is missing,
 * this function throws to prevent Host-header spoofing via open redirect.
 */
export function getBaseUrl(requestUrl?: string): string {
  const configured = process.env.NEXT_PUBLIC_BASE_URL?.trim();
  if (configured) {
    return normalizeConfiguredBaseUrl(configured);
  }
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Missing required environment variable: NEXT_PUBLIC_BASE_URL");
  }
  // Development fallback: derive origin from request URL with loopback normalization.
  if (requestUrl) {
    try {
      const url = new URL(requestUrl);
      if (
        url.hostname === "localhost" ||
        url.hostname === "::1" ||
        url.hostname === "[::1]"
      ) {
        url.hostname = "127.0.0.1";
      }
      return url.origin;
    } catch {
      // fall through to default
    }
  }
  return "http://localhost:3000";
}
