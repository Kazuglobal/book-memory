import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const STRIPE_ENV = {
  STRIPE_SECRET_KEY: "sk_test_123",
  STRIPE_PRICE_LIGHT: "price_light",
  STRIPE_PRICE_STANDARD: "price_standard",
  STRIPE_PRICE_PREMIUM: "price_premium",
  STRIPE_WEBHOOK_SECRET: "whsec_123",
};

const LEGAL_ENV = {
  LEGAL_SELLER_NAME: "思い出絵本スタジオ",
  LEGAL_OPERATOR_NAME: "山田花子",
  LEGAL_ADDRESS: "東京都千代田区1-2-3",
  LEGAL_CONTACT_EMAIL: "support@example.com",
  LEGAL_ADDRESS_NOTE: "番地は請求があれば遅滞なく開示します。",
  LEGAL_PHONE_NOTE: "電話番号は請求があれば遅滞なく開示します。",
};

const PRODUCTION_ENV = {
  ...STRIPE_ENV,
  ...LEGAL_ENV,
  NODE_ENV: "production",
  DEPLOYMENT_PLATFORM: "cloudflare",
  DEPLOYMENT_TIER: "production",
  DATABASE_URL: "",
  DIRECT_URL: "",
  GEMINI_API_KEY: "gemini-production-key",
  GEMINI_DAILY_CALL_LIMIT: "1000",
  BOOK_STORAGE_DRIVER: "r2",
  BOOK_STORAGE_BASE_URL: "",
  BOOK_STORAGE_WRITE_TOKEN: "",
  BOOK_OWNER_SECRET: "book-owner-token-1234567890abcdef",
  INTERVIEW_OWNER_SECRET: "interview-owner-token-1234567890abcdef",
  BOOK_ENGAGEMENT_SECRET: "engagement-token-1234567890abcdef",
  BOOK_RECOVERY_SECRET: "recovery-token-1234567890abcdef12",
  SHELF_OWNER_SECRET: "shelf-owner-token-1234567890abcdef",
  CRON_SECRET: "cron-token-1234567890abcdef123456",
  KV_REST_API_URL: "",
  KV_REST_API_TOKEN: "",
  RATELIMIT_TRUSTED_PROXY: "cloudflare",
  NEXT_PUBLIC_BASE_URL: "https://app.example.com",
  NEXT_PUBLIC_SITE_URL: "https://app.example.com",
  STRIPE_SECRET_KEY: "rk_live_1234567890abcdef",
  SUPPORT_MONITORING_OWNER: "ops@example.com",
  SUPPORT_RESPONSE_TARGET_HOURS: "24",
  EMAIL_DRIVER: "resend",
  RESEND_API_KEY: "re_test_123",
  EMAIL_FROM: "noreply@example.com",
};

const STAGING_ENV = {
  ...PRODUCTION_ENV,
  DEPLOYMENT_TIER: "staging",
  STRIPE_SECRET_KEY: "rk_test_1234567890abcdef",
  EMAIL_DRIVER: "console",
  RESEND_API_KEY: "",
  EMAIL_FROM: "",
};

function stubEnv(entries: Record<string, string>) {
  for (const [key, value] of Object.entries(entries)) {
    vi.stubEnv(key, value);
  }
}

function stubRequiredEnv() {
  stubEnv({
    ...STRIPE_ENV,
    ...LEGAL_ENV,
  });
}

describe("appConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("reads legal disclosure values from environment variables", async () => {
    stubRequiredEnv();

    const { getLegalDisclosure } = await import("@/lib/appConfig");

    expect(getLegalDisclosure()).toEqual({
      sellerName: LEGAL_ENV.LEGAL_SELLER_NAME,
      operatorName: LEGAL_ENV.LEGAL_OPERATOR_NAME,
      address: LEGAL_ENV.LEGAL_ADDRESS,
      contactEmail: LEGAL_ENV.LEGAL_CONTACT_EMAIL,
      addressNote: LEGAL_ENV.LEGAL_ADDRESS_NOTE,
      phoneNote: LEGAL_ENV.LEGAL_PHONE_NOTE,
    });
  });

  it("reports the missing legal env key clearly", async () => {
    stubRequiredEnv();
    vi.stubEnv("LEGAL_SELLER_NAME", "");

    const { getLegalDisclosure } = await import("@/lib/appConfig");

    expect(() => getLegalDisclosure()).toThrow(/LEGAL_SELLER_NAME/);
  });

  it("reports missing Stripe webhook secret clearly", async () => {
    stubRequiredEnv();
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");

    const { getStripeWebhookSecret } = await import("@/lib/appConfig");

    expect(() => getStripeWebhookSecret()).toThrow(/STRIPE_WEBHOOK_SECRET/);
  });

  it("defaults Stripe tax mode to manual", async () => {
    vi.stubEnv("STRIPE_TAX_MODE", "");

    const { getStripeTaxMode } = await import("@/lib/appConfig");

    expect(getStripeTaxMode()).toBe("manual");
  });

  it("reads automatic Stripe tax mode", async () => {
    vi.stubEnv("STRIPE_TAX_MODE", "automatic");

    const { getStripeTaxMode } = await import("@/lib/appConfig");

    expect(getStripeTaxMode()).toBe("automatic");
  });

  it("rejects invalid Stripe tax mode values", async () => {
    vi.stubEnv("STRIPE_TAX_MODE", "sometimes");

    const { getStripeTaxMode } = await import("@/lib/appConfig");

    expect(() => getStripeTaxMode()).toThrow("STRIPE_TAX_MODE");
  });

  it("reports missing Stripe price IDs clearly", async () => {
    stubRequiredEnv();
    vi.stubEnv("STRIPE_PRICE_STANDARD", "");

    const { getStripePrices } = await import("@/lib/appConfig");

    expect(() => getStripePrices()).toThrow(/STRIPE_PRICE_STANDARD/);
  });

  it("reads support configuration with contact and response target", async () => {
    stubRequiredEnv();
    vi.stubEnv("SUPPORT_RESPONSE_TARGET_HOURS", "24");

    const { getSupportConfig } = await import("@/lib/appConfig");

    expect(getSupportConfig()).toEqual({
      contactEmail: LEGAL_ENV.LEGAL_CONTACT_EMAIL,
      responseTargetHours: 24,
    });
  });

  it("rejects invalid support response target values", async () => {
    stubRequiredEnv();
    vi.stubEnv("SUPPORT_RESPONSE_TARGET_HOURS", "0");

    const { getSupportConfig } = await import("@/lib/appConfig");

    expect(() => getSupportConfig()).toThrow("SUPPORT_RESPONSE_TARGET_HOURS");
  });

  it("getBaseUrl returns NEXT_PUBLIC_BASE_URL when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://app.example.com");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(getBaseUrl()).toBe("https://app.example.com");
    expect(getBaseUrl("http://attacker.example.com/api/checkout")).toBe(
      "https://app.example.com"
    );
  });

  it("getBaseUrl uses the current loopback port in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://127.0.0.1:3000");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(getBaseUrl("http://127.0.0.1:3103/api/checkout")).toBe(
      "http://127.0.0.1:3103"
    );
    expect(getBaseUrl("http://localhost:3103/api/checkout")).toBe(
      "http://localhost:3103"
    );
  });

  it("getBaseUrl rejects a configured Windows path", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "C:\\Users\\s1598\\edosaki");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(() => getBaseUrl()).toThrow(/NEXT_PUBLIC_BASE_URL/);
  });

  it("getBaseUrl rejects a configured value without http scheme", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "localhost:3000");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(() => getBaseUrl()).toThrow(/NEXT_PUBLIC_BASE_URL/);
  });

  it("getBaseUrl falls back to request origin when NEXT_PUBLIC_BASE_URL is not set", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
    vi.stubEnv("NODE_ENV", "development");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(getBaseUrl("http://localhost:3000/api/checkout")).toBe(
      "http://localhost:3000"
    );
  });

  it("getBaseUrl returns localhost default when no env var and no requestUrl (development)", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
    vi.stubEnv("NODE_ENV", "development");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(getBaseUrl()).toBe("http://localhost:3000");
  });

  it("getBaseUrl throws in non-development when NEXT_PUBLIC_BASE_URL is not set", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
    vi.stubEnv("NODE_ENV", "production");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(() => getBaseUrl()).toThrow("NEXT_PUBLIC_BASE_URL");
    expect(() => getBaseUrl("http://attacker.example.com/api/checkout")).toThrow(
      "NEXT_PUBLIC_BASE_URL"
    );
  });

  it("accepts Cloudflare D1 without a DATABASE_URL", async () => {
    stubEnv(PRODUCTION_ENV);

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).not.toThrow();
  });

  it("rejects local book storage in production runtime config", async () => {
    stubEnv({ ...PRODUCTION_ENV, BOOK_STORAGE_DRIVER: "local" });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("Production BOOK_STORAGE_DRIVER");
  });

  it("accepts complete production runtime config", async () => {
    stubEnv(PRODUCTION_ENV);

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).not.toThrow();
  });

  it("accepts Stripe test mode in staging", async () => {
    stubEnv(STAGING_ENV);

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).not.toThrow();
  });

  it("rejects live Stripe keys in staging", async () => {
    stubEnv({
      ...STAGING_ENV,
      STRIPE_SECRET_KEY: "rk_live_1234567890abcdef",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("Staging STRIPE_SECRET_KEY");
  });

  it("requires an explicit deployment tier on Cloudflare", async () => {
    stubEnv({ ...PRODUCTION_ENV, DEPLOYMENT_TIER: "" });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("DEPLOYMENT_TIER");
  });

  it("requires independent recovery, shelf, and cron secrets", async () => {
    for (const key of [
      "BOOK_RECOVERY_SECRET",
      "SHELF_OWNER_SECRET",
      "CRON_SECRET",
    ] as const) {
      vi.unstubAllEnvs();
      vi.resetModules();
      stubEnv({ ...PRODUCTION_ENV, [key]: "" });

      const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

      expect(() => assertProductionRuntimeConfig(), key).toThrow(key);
    }
  });

  it("requires Resend or Cloudflare email delivery in production", async () => {
    stubEnv({ ...PRODUCTION_ENV, EMAIL_DRIVER: "console" });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow(
      "Production EMAIL_DRIVER must be resend or cloudflare"
    );
  });

  it("accepts Cloudflare Email Service in Cloudflare production without RESEND_API_KEY", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      EMAIL_DRIVER: "cloudflare",
      RESEND_API_KEY: "",
      EMAIL_FROM: "noreply@example.com",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).not.toThrow();
  });

  it("rejects EMAIL_DRIVER=cloudflare outside Cloudflare or without EMAIL_FROM", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      DEPLOYMENT_PLATFORM: "vercel",
      DATABASE_URL: "file:./prod.db",
      BOOK_STORAGE_DRIVER: "remote",
      BOOK_STORAGE_BASE_URL: "https://assets.example.com",
      BOOK_STORAGE_WRITE_TOKEN: "token",
      KV_REST_API_URL: "https://kv.example.com",
      KV_REST_API_TOKEN: "kv-token",
      EMAIL_DRIVER: "cloudflare",
      RESEND_API_KEY: "",
      EMAIL_FROM: "noreply@example.com",
    });

    let mod = await import("@/lib/appConfig");
    expect(() => mod.assertProductionRuntimeConfig()).toThrow(
      "EMAIL_DRIVER=cloudflare requires DEPLOYMENT_PLATFORM=cloudflare"
    );

    vi.unstubAllEnvs();
    vi.resetModules();
    stubEnv({
      ...PRODUCTION_ENV,
      EMAIL_DRIVER: "cloudflare",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
    });
    mod = await import("@/lib/appConfig");
    expect(() => mod.assertProductionRuntimeConfig()).toThrow("EMAIL_FROM");
  });

  it("requires Resend credentials when configured in staging", async () => {
    stubEnv({ ...STAGING_ENV, EMAIL_DRIVER: "resend", RESEND_API_KEY: "" });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("RESEND_API_KEY");
  });

  it("rejects an unknown deployment tier", async () => {
    stubEnv({ ...PRODUCTION_ENV, DEPLOYMENT_TIER: "preview" });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow(
      "DEPLOYMENT_TIER must be staging or production"
    );
  });

  it("rejects non-R2 storage on Cloudflare", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      BOOK_STORAGE_DRIVER: "remote",
      BOOK_STORAGE_BASE_URL: "https://assets.example.com",
      BOOK_STORAGE_WRITE_TOKEN: "token",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow(
      "Cloudflare production BOOK_STORAGE_DRIVER must be r2"
    );
  });

  it("rejects test Stripe keys in production runtime config", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      STRIPE_SECRET_KEY: "sk_test_123",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("Production STRIPE_SECRET_KEY");
  });

  it("rejects malformed Stripe price IDs in production runtime config", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      STRIPE_PRICE_PREMIUM: "premium-plan",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("Production Stripe price");
  });

  it("rejects malformed Stripe webhook secrets in production runtime config", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      STRIPE_WEBHOOK_SECRET: "webhook-secret",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("Production STRIPE_WEBHOOK_SECRET");
  });

  it("requires HTTPS public URLs in production runtime config", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      NEXT_PUBLIC_BASE_URL: "http://app.example.com",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("Production NEXT_PUBLIC_BASE_URL");
  });

  it("does not require HTTP storage credentials for the R2 binding", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      BOOK_STORAGE_BASE_URL: "",
      BOOK_STORAGE_WRITE_TOKEN: "",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).not.toThrow();
  });

  it("requires non-placeholder owner secrets in production runtime config", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      BOOK_OWNER_SECRET: "replace_with_a_long_random_secret",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("Production BOOK_OWNER_SECRET");
  });

  it("uses D1 for shared rate limiting without Redis credentials", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      KV_REST_API_URL: "",
      KV_REST_API_TOKEN: "",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).not.toThrow();
  });

  it("requires a trusted client identity source in production runtime config", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      RATELIMIT_TRUSTED_PROXY: "",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow(
      "Production rate limiting cannot identify clients"
    );
  });

  it("requires a support monitoring owner in production runtime config", async () => {
    stubEnv({
      ...PRODUCTION_ENV,
      SUPPORT_MONITORING_OWNER: "",
    });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("SUPPORT_MONITORING_OWNER");
  });

  it("requires a positive hosted Gemini daily limit", async () => {
    stubEnv({ ...PRODUCTION_ENV, GEMINI_DAILY_CALL_LIMIT: "0" });

    const { assertProductionRuntimeConfig } = await import("@/lib/appConfig");

    expect(() => assertProductionRuntimeConfig()).toThrow("GEMINI_DAILY_CALL_LIMIT");
  });

  it("renders the legal page using configured disclosure values", async () => {
    stubRequiredEnv();

    const { default: LegalPage } = await import("@/app/legal/page");
    const markup = renderToStaticMarkup(LegalPage());

    expect(markup).toContain(LEGAL_ENV.LEGAL_SELLER_NAME);
    expect(markup).toContain(LEGAL_ENV.LEGAL_OPERATOR_NAME);
    expect(markup).toContain(LEGAL_ENV.LEGAL_ADDRESS);
    expect(markup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
    expect(markup).toContain(LEGAL_ENV.LEGAL_PHONE_NOTE);
    expect(markup).toContain("決済後に絵本の生成が完了しなかった場合（一部のページの挿絵が生成できなかった場合を含みます）");
    expect(markup).toContain("重複請求");
    expect(markup).not.toContain("記載してください");
  });

  it("renders the English legal page with payment and refund terms", async () => {
    stubRequiredEnv();

    const { default: EnglishLegalPage } = await import("@/app/en/legal/page");
    const markup = renderToStaticMarkup(EnglishLegalPage());

    expect(markup).toContain("Transaction Terms");
    expect(markup).toContain("Credit card payments are processed by Stripe");
    expect(markup).toContain("A full refund will be issued");
    expect(markup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
  });

  it("requests disclosure by email without publishing the private details", async () => {
    stubRequiredEnv();
    vi.stubEnv("LEGAL_DISCLOSURE_ON_REQUEST", "true");

    const { default: LegalPage } = await import("@/app/legal/page");
    const { default: EnglishLegalPage } = await import("@/app/en/legal/page");
    const { default: TermsPage } = await import("@/app/legal/terms/page");
    const ja = renderToStaticMarkup(LegalPage());
    const en = renderToStaticMarkup(EnglishLegalPage());

    for (const markup of [ja, en, renderToStaticMarkup(TermsPage())]) {
      expect(markup).not.toContain(LEGAL_ENV.LEGAL_SELLER_NAME);
      expect(markup).not.toContain(LEGAL_ENV.LEGAL_OPERATOR_NAME);
      expect(markup).not.toContain(LEGAL_ENV.LEGAL_ADDRESS);
    }
    expect(ja).toContain("遅滞なく電子メールで開示します");
    expect(en).toContain("before placing an order");
    for (const markup of [ja, en]) {
      expect(markup).toContain(`href="mailto:${LEGAL_ENV.LEGAL_CONTACT_EMAIL}"`);
      expect(markup).toContain("680");
    }
    expect(ja).toContain("返品・キャンセル");
    expect(en).toContain("Refunds and Cancellations");
  });

  it("renders Japanese and English support pages with contact and response target", async () => {
    stubRequiredEnv();
    vi.stubEnv("SUPPORT_RESPONSE_TARGET_HOURS", "24");

    const { default: SupportPage } = await import("@/app/support/page");
    const { default: EnglishSupportPage } = await import("@/app/en/support/page");
    const jaMarkup = renderToStaticMarkup(SupportPage());
    const enMarkup = renderToStaticMarkup(EnglishSupportPage());

    expect(jaMarkup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
    expect(jaMarkup).toContain("24 時間以内");
    expect(jaMarkup).toContain("データ削除");
    expect(enMarkup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
    expect(enMarkup).toContain("within 24 hours");
    expect(enMarkup).toContain("Data Deletion");
  });

  it("renders the privacy page with the configured contact email", async () => {
    stubRequiredEnv();

    const { default: PrivacyPage } = await import("@/app/legal/privacy/page");
    const markup = renderToStaticMarkup(PrivacyPage());

    expect(markup).toContain("プライバシーポリシー");
    expect(markup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
    expect(markup).not.toContain("準備中の草案");
  });

  it("reuses the legal disclosure page for /legal/tokusho", async () => {
    stubRequiredEnv();

    const { default: TokushoPage } = await import("@/app/legal/tokusho/page");
    const markup = renderToStaticMarkup(TokushoPage());

    expect(markup).toContain(LEGAL_ENV.LEGAL_SELLER_NAME);
    expect(markup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
    expect(markup).not.toContain("準備中");
  });
});
