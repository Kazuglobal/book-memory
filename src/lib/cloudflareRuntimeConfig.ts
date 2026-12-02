import {
  hasLoopbackTurnstileHostname,
  isTurnstileTestingKey,
  parseTurnstileHostnames,
} from "./turnstile";

const REQUIRED_TEXT = [
  "GEMINI_API_KEY",
  "GEMINI_DAILY_CALL_LIMIT",
  "BOOK_OWNER_SECRET",
  "INTERVIEW_OWNER_SECRET",
  "BOOK_ENGAGEMENT_SECRET",
  "BOOK_RECOVERY_SECRET",
  "SHELF_OWNER_SECRET",
  "CRON_SECRET",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_LIGHT",
  "STRIPE_PRICE_STANDARD",
  "STRIPE_PRICE_PREMIUM",
  "NEXT_PUBLIC_BASE_URL",
  "NEXT_PUBLIC_SITE_URL",
  "LEGAL_SELLER_NAME",
  "LEGAL_OPERATOR_NAME",
  "LEGAL_ADDRESS",
  "LEGAL_CONTACT_EMAIL",
  "SUPPORT_MONITORING_OWNER",
] as const;

const STRONG_SECRETS = [
  "BOOK_OWNER_SECRET",
  "INTERVIEW_OWNER_SECRET",
  "BOOK_ENGAGEMENT_SECRET",
  "BOOK_RECOVERY_SECRET",
  "SHELF_OWNER_SECRET",
  "CRON_SECRET",
] as const;

function requireText(env: Record<string, unknown>, name: string): string {
  const value = env[name];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing Cloudflare Worker binding: ${name}`);
  }
  return value.trim();
}

function requireHttps(env: Record<string, unknown>, name: string): void {
  const raw = requireText(env, name);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} must be an absolute HTTPS URL`);
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error(`${name} must be an absolute HTTPS URL without credentials, query, or hash`);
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

export function assertCloudflareRuntimeConfig(envValue: CloudflareEnv): void {
  const env = envValue as unknown as Record<string, unknown>;
  for (const name of REQUIRED_TEXT) requireText(env, name);

  if (env.DEPLOYMENT_PLATFORM !== "cloudflare") {
    throw new Error("DEPLOYMENT_PLATFORM must be cloudflare");
  }
  const tier = requireText(env, "DEPLOYMENT_TIER");
  if (tier !== "staging" && tier !== "production") {
    throw new Error("DEPLOYMENT_TIER must be staging or production");
  }
  if (env.BOOK_STORAGE_DRIVER !== "r2" || !env.BOOK_ASSETS) {
    throw new Error("Cloudflare Workers require the private BOOK_ASSETS R2 binding");
  }
  if (!env.BOOK_GENERATION_QUEUE) {
    throw new Error("Cloudflare Workers require the BOOK_GENERATION_QUEUE binding");
  }
  if (!env.DB) throw new Error("Cloudflare Workers require the DB D1 binding");
  if (env.RATELIMIT_TRUSTED_PROXY !== "cloudflare") {
    throw new Error("RATELIMIT_TRUSTED_PROXY must be cloudflare");
  }
  if (env.CSP_MODE !== "enforce") throw new Error("CSP_MODE must be enforce");

  requireHttps(env, "NEXT_PUBLIC_BASE_URL");
  requireHttps(env, "NEXT_PUBLIC_SITE_URL");
  for (const name of STRONG_SECRETS) {
    const value = requireText(env, name).toLowerCase();
    if (
      value.length < 32 ||
      value.includes("replace") ||
      value.includes("placeholder") ||
      value.includes("example")
    ) {
      throw new Error(`${name} must be a non-placeholder secret with at least 32 characters`);
    }
  }

  if (tier === "production" && typeof env.STAGING_FORCE_IMAGE_FAILURE_PAGES === "string" && env.STAGING_FORCE_IMAGE_FAILURE_PAGES.trim()) {
    throw new Error("STAGING_FORCE_IMAGE_FAILURE_PAGES must not be set in production");
  }

  const dailyLimit = Number(requireText(env, "GEMINI_DAILY_CALL_LIMIT"));
  if (!Number.isInteger(dailyLimit) || dailyLimit <= 0) {
    throw new Error("GEMINI_DAILY_CALL_LIMIT must be a positive integer");
  }
  if (typeof env.FREE_BOOK_DAILY_LIMIT === "string" && env.FREE_BOOK_DAILY_LIMIT.trim()) {
    const freeLimit = Number(env.FREE_BOOK_DAILY_LIMIT.trim());
    if (!Number.isInteger(freeLimit) || freeLimit <= 0) {
      throw new Error("FREE_BOOK_DAILY_LIMIT must be a positive integer");
    }
  }
  if (tier === "production") {
    const turnstileSiteKey =
      typeof env.NEXT_PUBLIC_TURNSTILE_SITE_KEY === "string"
        ? env.NEXT_PUBLIC_TURNSTILE_SITE_KEY.trim()
        : "";
    const turnstileSecret =
      typeof env.TURNSTILE_SECRET === "string" ? env.TURNSTILE_SECRET.trim() : "";
    const turnstileHostnames =
      typeof env.TURNSTILE_HOSTNAMES === "string"
        ? parseTurnstileHostnames(env.TURNSTILE_HOSTNAMES)
        : new Set<string>();

    if (turnstileSiteKey && isTurnstileTestingKey(turnstileSiteKey)) {
      throw new Error("Production NEXT_PUBLIC_TURNSTILE_SITE_KEY must not be a test key");
    }
    if (turnstileSecret && isTurnstileTestingKey(turnstileSecret)) {
      throw new Error("Production TURNSTILE_SECRET must not be a test key");
    }
    if (hasLoopbackTurnstileHostname(turnstileHostnames)) {
      throw new Error("Production TURNSTILE_HOSTNAMES must not include localhost or 127.0.0.1");
    }
  }
  const stripeKey = requireText(env, "STRIPE_SECRET_KEY");
  const stripePattern = tier === "staging" ? /^(sk|rk)_test_/ : /^(sk|rk)_live_/;
  if (!stripePattern.test(stripeKey)) {
    throw new Error(`${tier} uses the wrong Stripe key mode`);
  }
  if (!requireText(env, "STRIPE_WEBHOOK_SECRET").startsWith("whsec_")) {
    throw new Error("STRIPE_WEBHOOK_SECRET must start with whsec_");
  }
  for (const name of ["STRIPE_PRICE_LIGHT", "STRIPE_PRICE_STANDARD", "STRIPE_PRICE_PREMIUM"]) {
    if (!requireText(env, name).startsWith("price_")) {
      throw new Error(`${name} must start with price_`);
    }
  }

  const emailDriver = requireText(env, "EMAIL_DRIVER").toLowerCase();
  if (tier === "production" && emailDriver !== "resend" && emailDriver !== "cloudflare") {
    throw new Error("Production EMAIL_DRIVER must be resend or cloudflare");
  }
  if (emailDriver !== "console" && emailDriver !== "resend" && emailDriver !== "cloudflare") {
    throw new Error("EMAIL_DRIVER must be console, resend, or cloudflare");
  }
  if (emailDriver === "resend") {
    requireText(env, "RESEND_API_KEY");
    assertValidEmailFrom(requireText(env, "EMAIL_FROM"));
  }
  if (emailDriver === "cloudflare") {
    const emailBinding = env.EMAIL as { send?: unknown } | undefined;
    if (!emailBinding || typeof emailBinding.send !== "function") {
      throw new Error("EMAIL_DRIVER=cloudflare requires the EMAIL send_email binding");
    }
    assertValidEmailFrom(requireText(env, "EMAIL_FROM"));
  }
}
