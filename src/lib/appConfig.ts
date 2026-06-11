import "server-only";

import { hasTrustedClientKeySource } from "./rateLimit";

export interface LegalDisclosure {
  sellerName: string;
  operatorName: string;
  address: string;
  contactEmail: string;
  addressNote?: string;
  phoneNote?: string;
}

export interface SupportConfig {
  contactEmail: string;
  responseTargetHours: number;
}

type StripePrices = {
  light: string;
  standard: string;
  premium: string;
};

export type StripeTaxMode = "manual" | "automatic";

const PRISMA_DATASOURCE_PROVIDER: string = "postgresql";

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

function isProductionLike(): boolean {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return false;
  }

  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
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

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function normalizeLoopbackUrlOrigin(requestUrl: string): string | null {
  try {
    const url = new URL(requestUrl);
    if (!isLoopbackHost(url.hostname)) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function requireHttpsPublicUrl(name: "NEXT_PUBLIC_BASE_URL" | "NEXT_PUBLIC_SITE_URL"): void {
  const value = requireEnv(name);
  const normalized = normalizeConfiguredBaseUrl(value);
  if (!normalized.startsWith("https://")) {
    throw new Error(`Production ${name} must use https`);
  }
}

function isPostgresUrl(value: string): boolean {
  return value.startsWith("postgres://") || value.startsWith("postgresql://");
}

function requireProductionDatabaseConfig(): void {
  if (PRISMA_DATASOURCE_PROVIDER !== "postgresql") {
    throw new Error(
      "Production Prisma datasource must be PostgreSQL before release"
    );
  }

  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  if (!isPostgresUrl(databaseUrl)) {
    throw new Error("Production DATABASE_URL must use PostgreSQL");
  }

  const directUrl = process.env.DIRECT_URL?.trim() ?? "";
  if (!isPostgresUrl(directUrl)) {
    throw new Error("Production DIRECT_URL must use PostgreSQL for Prisma migrations");
  }

  let parsedDirectUrl: URL;
  try {
    parsedDirectUrl = new URL(directUrl);
  } catch {
    throw new Error("Production DIRECT_URL must be a valid PostgreSQL URL");
  }

  if (
    parsedDirectUrl.searchParams.get("pgbouncer") === "true" ||
    parsedDirectUrl.port === "6543"
  ) {
    throw new Error(
      "Production DIRECT_URL must use a direct or Supavisor session connection, not transaction pooling"
    );
  }
}

function requireStrongSecret(
  name: "BOOK_OWNER_SECRET" | "INTERVIEW_OWNER_SECRET" | "BOOK_ENGAGEMENT_SECRET"
): void {
  const value = requireEnv(name);
  const lower = value.toLowerCase();
  const obviousPlaceholder =
    lower.includes("replace") ||
    lower.includes("placeholder") ||
    lower.includes("example") ||
    lower.includes("secret");

  if (value.length < 32 || obviousPlaceholder) {
    throw new Error(`Production ${name} must be a non-placeholder secret with at least 32 characters`);
  }
}

function requireSharedRateLimitStore(): void {
  const hasVercelKv = Boolean(process.env.KV_REST_API_URL?.trim() && process.env.KV_REST_API_TOKEN?.trim());
  const hasUpstash = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
  const hasGenericRedis = Boolean(
    process.env.RATELIMIT_REDIS_REST_URL?.trim() && process.env.RATELIMIT_REDIS_REST_TOKEN?.trim()
  );

  if (!hasVercelKv && !hasUpstash && !hasGenericRedis) {
    throw new Error(
      "Production rate limiting requires KV_REST_API_URL/KV_REST_API_TOKEN, UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN, or RATELIMIT_REDIS_REST_URL/RATELIMIT_REDIS_REST_TOKEN"
    );
  }
}

function requireTrustedClientKeySource(): void {
  if (!hasTrustedClientKeySource()) {
    throw new Error(
      "Production rate limiting cannot identify clients: set RATELIMIT_TRUSTED_PROXY " +
        "(vercel|cloudflare|fly|akamai|netlify) for your platform, or TRUST_PROXY_HEADERS=true " +
        "behind a proxy that overwrites x-forwarded-for. Vercel is auto-detected via VERCEL=1."
    );
  }
}

function requireSupportMonitoring(): void {
  requireEnv("SUPPORT_MONITORING_OWNER");
  getSupportConfig();
}

function requireProductionStripeConfig(): void {
  const stripeSecretKey = getStripeSecretKey();
  if (!/^(sk|rk)_live_/.test(stripeSecretKey)) {
    throw new Error(
      "Production STRIPE_SECRET_KEY must be a live Stripe secret key or restricted key"
    );
  }

  const prices = getStripePrices();
  for (const [plan, priceId] of Object.entries(prices)) {
    if (!priceId.startsWith("price_")) {
      throw new Error(`Production Stripe price for ${plan} must be a Stripe price_ ID`);
    }
  }

  if (!getStripeWebhookSecret().startsWith("whsec_")) {
    throw new Error("Production STRIPE_WEBHOOK_SECRET must be a Stripe whsec_ secret");
  }

  getStripeTaxMode();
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

export function getSupportConfig(): SupportConfig {
  const responseTargetHours = Number(
    optionalEnv("SUPPORT_RESPONSE_TARGET_HOURS") ?? "48"
  );

  if (
    !Number.isInteger(responseTargetHours) ||
    responseTargetHours < 1 ||
    responseTargetHours > 168
  ) {
    throw new Error("SUPPORT_RESPONSE_TARGET_HOURS must be an integer from 1 to 168");
  }

  return {
    contactEmail: requireEnv("LEGAL_CONTACT_EMAIL"),
    responseTargetHours,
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

export function getBookEngagementSecret(): string {
  const configured = optionalEnv("BOOK_ENGAGEMENT_SECRET");
  if (configured) {
    return configured;
  }

  if (isProductionLike()) {
    throw new Error("Missing required environment variable: BOOK_ENGAGEMENT_SECRET");
  }

  return "development_book_engagement_secret_please_replace";
}

export function getStripeTaxMode(): StripeTaxMode {
  const value = (process.env.STRIPE_TAX_MODE?.trim() || "manual").toLowerCase();
  if (value !== "manual" && value !== "automatic") {
    throw new Error("STRIPE_TAX_MODE must be manual or automatic");
  }
  return value;
}

export function assertProductionRuntimeConfig(): void {
  if (!isProductionLike()) {
    return;
  }

  requireProductionDatabaseConfig();

  if ((process.env.BOOK_STORAGE_DRIVER ?? "local") === "local") {
    throw new Error("Production BOOK_STORAGE_DRIVER must use remote storage, not local filesystem storage");
  }

  if (
    process.env.BOOK_STORAGE_DRIVER !== "remote" &&
    process.env.BOOK_STORAGE_DRIVER !== "supabase"
  ) {
    throw new Error("Production BOOK_STORAGE_DRIVER must be remote or supabase");
  }

  requireEnv("BOOK_STORAGE_BASE_URL");
  requireEnv("BOOK_STORAGE_WRITE_TOKEN");

  if (process.env.BOOK_STORAGE_DRIVER === "supabase") {
    requireEnv("BOOK_STORAGE_BUCKET");
  }
  requireEnv("GEMINI_API_KEY");
  requireHttpsPublicUrl("NEXT_PUBLIC_BASE_URL");
  requireHttpsPublicUrl("NEXT_PUBLIC_SITE_URL");
  requireStrongSecret("BOOK_OWNER_SECRET");
  requireStrongSecret("INTERVIEW_OWNER_SECRET");
  requireStrongSecret("BOOK_ENGAGEMENT_SECRET");
  requireSharedRateLimitStore();
  requireTrustedClientKeySource();
  getLegalDisclosure();
  requireSupportMonitoring();
  requireProductionStripeConfig();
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
    if (process.env.NODE_ENV === "development" && requestUrl) {
      const configuredUrl = new URL(normalizeConfiguredBaseUrl(configured));
      const requestOrigin = normalizeLoopbackUrlOrigin(requestUrl);
      if (requestOrigin && isLoopbackHost(configuredUrl.hostname)) {
        return requestOrigin;
      }
    }
    return normalizeConfiguredBaseUrl(configured);
  }
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Missing required environment variable: NEXT_PUBLIC_BASE_URL");
  }
  // Development fallback: derive origin from request URL with loopback normalization.
  if (requestUrl) {
    const requestOrigin = normalizeLoopbackUrlOrigin(requestUrl);
    if (requestOrigin) {
      return requestOrigin;
    }
  }
  return "http://localhost:3000";
}
