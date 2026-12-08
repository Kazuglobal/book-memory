import "server-only";

import { hasTrustedClientKeySource } from "./rateLimit";

export interface LegalDisclosure {
  sellerName: string;
  operatorName: string;
  address: string;
  contactEmail: string;
  addressNote?: string;
  phoneNote?: string;
  discloseOnRequest?: true;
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
export type DeploymentTier = "staging" | "production";

const PRISMA_DATASOURCE_PROVIDER: string = "sqlite";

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

export function getDeploymentTier(): DeploymentTier {
  const configured = optionalEnv("DEPLOYMENT_TIER");
  if (configured === "staging" || configured === "production") {
    return configured;
  }

  if (configured) {
    throw new Error("DEPLOYMENT_TIER must be staging or production");
  }

  if (process.env.DEPLOYMENT_PLATFORM === "cloudflare") {
    throw new Error("Missing required environment variable: DEPLOYMENT_TIER");
  }

  // Existing non-Cloudflare production installations predate deployment tiers.
  // Preserve their behavior while requiring an explicit tier on Cloudflare.
  return "production";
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

function requireProductionDatabaseConfig(): void {
  if (PRISMA_DATASOURCE_PROVIDER !== "sqlite") {
    throw new Error("Production Prisma datasource must use SQLite semantics for D1");
  }

  if (process.env.DEPLOYMENT_PLATFORM !== "cloudflare") {
    const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
    if (!databaseUrl.startsWith("file:")) {
      throw new Error(
        "Non-Cloudflare production DATABASE_URL must be a local SQLite file URL"
      );
    }
  }
}

function requireStrongSecret(
  name:
    | "BOOK_OWNER_SECRET"
    | "INTERVIEW_OWNER_SECRET"
    | "BOOK_ENGAGEMENT_SECRET"
    | "BOOK_RECOVERY_SECRET"
    | "SHELF_OWNER_SECRET"
    | "CRON_SECRET"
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

const EMAIL_FROM_PLAIN_RE =
  /^[^\x00-\x20\x7f@<>,;"\\()[\]:]+@[^\x00-\x20\x7f@<>,;"\\()[\]:]+\.[^\x00-\x20\x7f@<>,;"\\()[\]:]+$/;
const EMAIL_FROM_NAMED_RE =
  /^[^<>]*<[^\x00-\x20\x7f@<>,;"\\()[\]:]+@[^\x00-\x20\x7f@<>,;"\\()[\]:]+\.[^\x00-\x20\x7f@<>,;"\\()[\]:]+>$/;

function assertValidEmailFrom(raw: string): void {
  if (/[\x00-\x1f\x7f]/.test(raw)) {
    throw new Error("EMAIL_FROM must be a valid email address");
  }
  const trimmed = raw.trim();
  if (!EMAIL_FROM_PLAIN_RE.test(trimmed) && !EMAIL_FROM_NAMED_RE.test(trimmed)) {
    throw new Error("EMAIL_FROM must be a valid email address");
  }
}

function requireHostedEmailConfig(tier: DeploymentTier): void {
  const driver = requireEnv("EMAIL_DRIVER").toLowerCase();
  if (tier === "production" && driver !== "resend" && driver !== "cloudflare") {
    throw new Error("Production EMAIL_DRIVER must be resend or cloudflare");
  }
  if (driver !== "console" && driver !== "resend" && driver !== "cloudflare") {
    throw new Error("Hosted EMAIL_DRIVER must be console, resend, or cloudflare");
  }
  if (driver === "resend") {
    requireEnv("RESEND_API_KEY");
    assertValidEmailFrom(requireEnv("EMAIL_FROM"));
  }
  if (driver === "cloudflare") {
    if (process.env.DEPLOYMENT_PLATFORM !== "cloudflare") {
      throw new Error("EMAIL_DRIVER=cloudflare requires DEPLOYMENT_PLATFORM=cloudflare");
    }
    assertValidEmailFrom(requireEnv("EMAIL_FROM"));
  }
}

function requireSharedRateLimitStore(): void {
  if (process.env.DEPLOYMENT_PLATFORM === "cloudflare") {
    return;
  }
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

function requireGeminiDailyCallLimit(): void {
  const value = Number(requireEnv("GEMINI_DAILY_CALL_LIMIT"));
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("GEMINI_DAILY_CALL_LIMIT must be a positive integer");
  }
}

function requireHostedStripeConfig(tier: DeploymentTier): void {
  const label = tier === "staging" ? "Staging" : "Production";
  const stripeSecretKey = getStripeSecretKey();
  const expectedKeyPattern =
    tier === "staging" ? /^(sk|rk)_test_/ : /^(sk|rk)_live_/;
  if (!expectedKeyPattern.test(stripeSecretKey)) {
    throw new Error(
      `${label} STRIPE_SECRET_KEY must be a ${tier === "staging" ? "test" : "live"} Stripe secret key or restricted key`
    );
  }

  const prices = getStripePrices();
  for (const [plan, priceId] of Object.entries(prices)) {
    if (!priceId.startsWith("price_")) {
      throw new Error(`${label} Stripe price for ${plan} must be a Stripe price_ ID`);
    }
  }

  if (!getStripeWebhookSecret().startsWith("whsec_")) {
    throw new Error(`${label} STRIPE_WEBHOOK_SECRET must be a Stripe whsec_ secret`);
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
    ...(optionalEnv("LEGAL_DISCLOSURE_ON_REQUEST") === "true" ? { discloseOnRequest: true } : {}),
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

  const deploymentTier = getDeploymentTier();

  requireProductionDatabaseConfig();

  if ((process.env.BOOK_STORAGE_DRIVER ?? "local") === "local") {
    throw new Error("Production BOOK_STORAGE_DRIVER must use remote storage, not local filesystem storage");
  }

  if (process.env.DEPLOYMENT_PLATFORM === "cloudflare") {
    if (process.env.BOOK_STORAGE_DRIVER !== "r2") {
      throw new Error("Cloudflare production BOOK_STORAGE_DRIVER must be r2");
    }
  } else if (process.env.BOOK_STORAGE_DRIVER !== "remote") {
    throw new Error("Production BOOK_STORAGE_DRIVER must be remote");
  }

  if (process.env.BOOK_STORAGE_DRIVER === "remote") {
    requireEnv("BOOK_STORAGE_BASE_URL");
    requireEnv("BOOK_STORAGE_WRITE_TOKEN");
  }
  requireEnv("GEMINI_API_KEY");
  requireGeminiDailyCallLimit();
  requireHttpsPublicUrl("NEXT_PUBLIC_BASE_URL");
  requireHttpsPublicUrl("NEXT_PUBLIC_SITE_URL");
  requireStrongSecret("BOOK_OWNER_SECRET");
  requireStrongSecret("INTERVIEW_OWNER_SECRET");
  requireStrongSecret("BOOK_ENGAGEMENT_SECRET");
  requireStrongSecret("BOOK_RECOVERY_SECRET");
  requireStrongSecret("SHELF_OWNER_SECRET");
  requireStrongSecret("CRON_SECRET");
  requireSharedRateLimitStore();
  requireTrustedClientKeySource();
  getLegalDisclosure();
  requireSupportMonitoring();
  requireHostedEmailConfig(deploymentTier);
  requireHostedStripeConfig(deploymentTier);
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
