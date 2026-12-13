import { describe, expect, it } from "vitest";
import { assertCloudflareRuntimeConfig } from "@/lib/cloudflareRuntimeConfig";

function env(overrides: Record<string, unknown> = {}): CloudflareEnv {
  return {
    DB: {} as D1Database,
    BOOK_ASSETS: {} as R2Bucket,
    ASSETS: {} as Fetcher,
    BOOK_GENERATION_QUEUE: { send: async () => ({}) },
    DEPLOYMENT_PLATFORM: "cloudflare",
    DEPLOYMENT_TIER: "staging",
    BOOK_STORAGE_DRIVER: "r2",
    RATELIMIT_TRUSTED_PROXY: "cloudflare",
    CSP_MODE: "enforce",
    GEMINI_API_KEY: "gemini-key",
    VERTEX_IMAGE_SERVICE_ACCOUNT_JSON: "test-service-account",
    GEMINI_DAILY_CALL_LIMIT: "100",
    BOOK_OWNER_SECRET: "b".repeat(40),
    INTERVIEW_OWNER_SECRET: "i".repeat(40),
    BOOK_ENGAGEMENT_SECRET: "e".repeat(40),
    BOOK_RECOVERY_SECRET: "r".repeat(40),
    SHELF_OWNER_SECRET: "s".repeat(40),
    CRON_SECRET: "c".repeat(40),
    STRIPE_SECRET_KEY: "sk_test_value",
    STRIPE_WEBHOOK_SECRET: "whsec_value",
    STRIPE_PRICE_LIGHT: "price_light",
    STRIPE_PRICE_STANDARD: "price_standard",
    STRIPE_PRICE_PREMIUM: "price_premium",
    TURNSTILE_SITE_KEY: "0x4AAAAAAArealSiteKey",
    TURNSTILE_SECRET: "0x4AAAAAAArealSecret",
    TURNSTILE_HOSTNAMES: "omoidana.com",
    NEXT_PUBLIC_BASE_URL: "https://staging.example.com",
    NEXT_PUBLIC_SITE_URL: "https://staging.example.com",
    LEGAL_SELLER_NAME: "seller",
    LEGAL_OPERATOR_NAME: "operator",
    LEGAL_ADDRESS: "address",
    LEGAL_CONTACT_EMAIL: "ops@example.com",
    SUPPORT_MONITORING_OWNER: "ops@example.com",
    EMAIL_DRIVER: "console",
    ...overrides,
  } as unknown as CloudflareEnv;
}

describe("Cloudflare Worker entry configuration", () => {
  it("accepts a complete staging environment", () => {
    expect(() => assertCloudflareRuntimeConfig(env())).not.toThrow();
  });

  it("fails closed without the D1 or private R2 binding", () => {
    expect(() => assertCloudflareRuntimeConfig(env({ DB: undefined }))).toThrow("DB");
    expect(() =>
      assertCloudflareRuntimeConfig(env({ BOOK_ASSETS: undefined }))
    ).toThrow("BOOK_ASSETS");
  });

  it("rejects an invalid global Gemini limit", () => {
    expect(() =>
      assertCloudflareRuntimeConfig(env({ GEMINI_DAILY_CALL_LIMIT: "0" }))
    ).toThrow("GEMINI_DAILY_CALL_LIMIT");
  });

  it("rejects Stripe test mode in production and requires a production email driver", () => {
    expect(() =>
      assertCloudflareRuntimeConfig(env({ DEPLOYMENT_TIER: "production" }))
    ).toThrow("Stripe key mode");
    expect(() =>
      assertCloudflareRuntimeConfig(
        env({
          DEPLOYMENT_TIER: "production",
          STRIPE_SECRET_KEY: "sk_live_value",
        })
      )
    ).toThrow("EMAIL_DRIVER");
  });

  it("refuses to start a production Worker that has the staging fault-injection variable", () => {
    const production = {
      DEPLOYMENT_TIER: "production",
      STRIPE_SECRET_KEY: "sk_live_value",
      EMAIL_DRIVER: "resend",
      RESEND_API_KEY: "re_key",
      EMAIL_FROM: "ehon@example.com",
    };
    expect(() => assertCloudflareRuntimeConfig(env(production))).not.toThrow();
    expect(() =>
      assertCloudflareRuntimeConfig(
        env({ ...production, STAGING_FORCE_IMAGE_FAILURE_PAGES: "1" })
      )
    ).toThrow("STAGING_FORCE_IMAGE_FAILURE_PAGES");
    // Staging may use it.
    expect(() =>
      assertCloudflareRuntimeConfig(env({ STAGING_FORCE_IMAGE_FAILURE_PAGES: "1" }))
    ).not.toThrow();
  });

  it("accepts EMAIL_DRIVER=cloudflare when EMAIL binding and EMAIL_FROM are present", () => {
    const cloudflareEmail = {
      DEPLOYMENT_TIER: "production",
      STRIPE_SECRET_KEY: "sk_live_value",
      EMAIL_DRIVER: "cloudflare",
      EMAIL_FROM: "noreply@example.com",
      EMAIL: { send: async () => ({ messageId: "msg-1" }) },
    };
    expect(() => assertCloudflareRuntimeConfig(env(cloudflareEmail))).not.toThrow();
    expect(() =>
      assertCloudflareRuntimeConfig(env({ ...cloudflareEmail, EMAIL: undefined }))
    ).toThrow("EMAIL send_email binding");
    expect(() =>
      assertCloudflareRuntimeConfig(env({ ...cloudflareEmail, EMAIL: {} }))
    ).toThrow("EMAIL send_email binding");
    expect(() =>
      assertCloudflareRuntimeConfig(env({ ...cloudflareEmail, EMAIL_FROM: "" }))
    ).toThrow("EMAIL_FROM");
    expect(() =>
      assertCloudflareRuntimeConfig(env({ ...cloudflareEmail, EMAIL_FROM: "not-an-email" }))
    ).toThrow("EMAIL_FROM must be a valid email address");
  });

  it("rejects invalid FREE_BOOK_DAILY_LIMIT and production Turnstile test keys or localhost hostnames", () => {
    expect(() =>
      assertCloudflareRuntimeConfig(env({ FREE_BOOK_DAILY_LIMIT: "0" }))
    ).toThrow("FREE_BOOK_DAILY_LIMIT");

    const production = {
      DEPLOYMENT_TIER: "production",
      STRIPE_SECRET_KEY: "sk_live_value",
      EMAIL_DRIVER: "resend",
      RESEND_API_KEY: "re_key",
      EMAIL_FROM: "ehon@example.com",
      FREE_BOOK_DAILY_LIMIT: "300",
    };

    expect(() =>
      assertCloudflareRuntimeConfig(
        env({
          ...production,
          TURNSTILE_SITE_KEY: "0x4AAAAAAArealSiteKey",
          TURNSTILE_SECRET: "0x4AAAAAAArealSecret",
          TURNSTILE_HOSTNAMES: "omoidana.com",
        })
      )
    ).not.toThrow();

    expect(() =>
      assertCloudflareRuntimeConfig(
        env({
          ...production,
          TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
        })
      )
    ).toThrow("TURNSTILE_SITE_KEY");

    expect(() =>
      assertCloudflareRuntimeConfig(
        env({
          ...production,
          TURNSTILE_SECRET: "1x0000000000000000000000000000000AA",
        })
      )
    ).toThrow("TURNSTILE_SECRET");

    expect(() =>
      assertCloudflareRuntimeConfig(
        env({
          ...production,
          TURNSTILE_HOSTNAMES: "omoidana.com,localhost",
        })
      )
    ).toThrow("TURNSTILE_HOSTNAMES");

    // Without them the free mini-book the landing page advertises is dead.
    const keys: Record<string, string> = {
      TURNSTILE_SITE_KEY: "0x4AAAAAAArealSiteKey",
      TURNSTILE_SECRET: "0x4AAAAAAArealSecret",
      TURNSTILE_HOSTNAMES: "omoidana.com",
    };
    for (const missing of Object.keys(keys)) {
      expect(() =>
        assertCloudflareRuntimeConfig(env({ ...production, ...keys, [missing]: "" }))
      ).toThrow(missing);
    }
  });
});
