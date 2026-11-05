import { describe, expect, it } from "vitest";

const readiness = await import("../../scripts/lib/cloudflare-release-readiness.mjs");

function validConfig() {
  const baseSecrets = [
    "GEMINI_API_KEY",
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
  ];
  const shared = {
    vars: {
      DEPLOYMENT_PLATFORM: "cloudflare",
      BOOK_STORAGE_DRIVER: "r2",
      RATELIMIT_TRUSTED_PROXY: "cloudflare",
      CSP_MODE: "enforce",
    },
    triggers: { crons: ["0 3 * * *", "0 4 * * 1", "*/10 * * * *", "30 3 * * *"] },
    observability: { enabled: true },
  };
  return {
    env: {
      staging: {
        ...structuredClone(shared),
        name: "omoide-ehon-staging",
        workers_dev: true,
        vars: { ...shared.vars, DEPLOYMENT_TIER: "staging", EMAIL_DRIVER: "console" },
        secrets: { required: baseSecrets },
        d1_databases: [
          {
            binding: "DB",
            database_name: "omoide-ehon-staging-db",
            database_id: "11111111-1111-4111-8111-111111111111",
            migrations_dir: "migrations",
          },
        ],
        r2_buckets: [{ binding: "BOOK_ASSETS", bucket_name: "omoide-ehon-staging-assets" }],
        queues: {
          producers: [
            {
              binding: "BOOK_GENERATION_QUEUE",
              queue: "omoide-ehon-staging-book-generation",
            },
          ],
          consumers: [
            {
              queue: "omoide-ehon-staging-book-generation",
              max_batch_size: 1,
              max_retries: 5,
              max_concurrency: 1,
              dead_letter_queue: "omoide-ehon-staging-book-generation-dlq",
            },
          ],
        },
      },
      production: {
        ...structuredClone(shared),
        name: "omoide-ehon",
        workers_dev: false,
        routes: [{ pattern: "ehon.example.com", custom_domain: true }],
        vars: { ...shared.vars, DEPLOYMENT_TIER: "production", EMAIL_DRIVER: "resend" },
        secrets: { required: [...baseSecrets, "RESEND_API_KEY", "EMAIL_FROM"] },
        d1_databases: [
          {
            binding: "DB",
            database_name: "omoide-ehon-production-db",
            database_id: "22222222-2222-4222-8222-222222222222",
            migrations_dir: "migrations",
          },
        ],
        r2_buckets: [{ binding: "BOOK_ASSETS", bucket_name: "omoide-ehon-production-assets" }],
        queues: {
          producers: [
            {
              binding: "BOOK_GENERATION_QUEUE",
              queue: "omoide-ehon-production-book-generation",
            },
          ],
          consumers: [
            {
              queue: "omoide-ehon-production-book-generation",
              max_batch_size: 1,
              max_retries: 5,
              max_concurrency: 1,
              dead_letter_queue: "omoide-ehon-production-book-generation-dlq",
            },
          ],
        },
      },
    },
  };
}

describe("Cloudflare release readiness", () => {
  it("parses JSONC without corrupting URL-like string values", () => {
    const parsed = readiness.parseWranglerConfig(`{
      // comment
      "url": "https://example.com/path/*not-comment*/",
      /* block */ "enabled": true
    }`);
    expect(parsed).toEqual({ url: "https://example.com/path/*not-comment*/", enabled: true });
  });

  it("accepts isolated staging and production release configuration", () => {
    const config = validConfig();
    expect(readiness.validateReleaseConfig(config, "staging")).toEqual([]);
    expect(
      readiness.validateReleaseConfig(config, "production", {
        domain: "https://ehon.example.com",
      })
    ).toEqual([]);
  });

  it("blocks placeholders, missing production routes, and missing secrets", () => {
    const config = validConfig();
    config.env.production.d1_databases[0].database_id =
      "00000000-0000-0000-0000-000000000000";
    config.env.production.routes = [];
    config.env.production.secrets.required = config.env.production.secrets.required.filter(
      (name: string) => name !== "RESEND_API_KEY"
    );

    expect(
      readiness.validateReleaseConfig(config, "production", {
        domain: "https://ehon.example.com",
      })
    ).toEqual(
      expect.arrayContaining([
        "env.production DB database_id must be a real D1 UUID",
        "env.production.secrets.required is missing RESEND_API_KEY",
        "env.production.routes must contain exactly one custom_domain route",
      ])
    );
  });

  it("names all four approved cron schedules when one is missing", () => {
    const config = validConfig();
    config.env.staging.triggers.crons = ["0 3 * * *", "0 4 * * 1"];

    expect(readiness.validateReleaseConfig(config, "staging")).toEqual([
      "env.staging.triggers.crons must be exactly the 4 approved schedules in order: " +
        "0 3 * * *, 0 4 * * 1, */10 * * * *, 30 3 * * *",
    ]);
  });

  it("compares every required secret name against the remote list", () => {
    const config = validConfig();
    const present = config.env.production.secrets.required.map((name: string) => ({ name }));
    expect(readiness.missingRemoteSecrets(present, "production")).toEqual([]);
    expect(
      readiness.missingRemoteSecrets(
        present.filter((entry: { name: string }) => entry.name !== "CRON_SECRET"),
        "production"
      )
    ).toContain("CRON_SECRET");
  });

  it("builds a staging-only secret payload without exposing unrelated env values", () => {
    const source = {
      GEMINI_API_KEY: "gemini-secret",
      STRIPE_SECRET_KEY: "sk_test_secret",
      STRIPE_WEBHOOK_SECRET: "whsec_secret",
      STRIPE_PRICE_LIGHT: "price_light",
      STRIPE_PRICE_STANDARD: "price_standard",
      STRIPE_PRICE_PREMIUM: "price_premium",
      LEGAL_SELLER_NAME: "販売者",
      LEGAL_OPERATOR_NAME: "運営者",
      LEGAL_ADDRESS: "東京都",
      LEGAL_CONTACT_EMAIL: "support@example.com",
      OPENAI_API_KEY: "must-not-upload",
      DIRECT_URL: "must-not-upload",
    };
    const baseUrl = "https://omoide-ehon-staging.globalbunny.workers.dev";
    const payload = readiness.buildStagingSecretPayload(source, {
      baseUrl,
      randomSecret: (name: string) => `${name}-`.padEnd(48, "x"),
    });

    expect(payload.NEXT_PUBLIC_BASE_URL).toBe(baseUrl);
    expect(payload.NEXT_PUBLIC_SITE_URL).toBe(baseUrl);
    expect(payload.SUPPORT_MONITORING_OWNER).toBe("support@example.com");
    expect(payload.BOOK_OWNER_SECRET).toHaveLength(48);
    expect(payload).not.toHaveProperty("OPENAI_API_KEY");
    expect(payload).not.toHaveProperty("DIRECT_URL");
    expect(Object.keys(payload)).toHaveLength(19);
  });

  it("rejects live Stripe credentials and an unrelated staging hostname", () => {
    const source = {
      GEMINI_API_KEY: "gemini-secret",
      STRIPE_SECRET_KEY: "sk_live_secret",
      STRIPE_WEBHOOK_SECRET: "whsec_secret",
      STRIPE_PRICE_LIGHT: "price_light",
      STRIPE_PRICE_STANDARD: "price_standard",
      STRIPE_PRICE_PREMIUM: "price_premium",
      LEGAL_SELLER_NAME: "販売者",
      LEGAL_OPERATOR_NAME: "運営者",
      LEGAL_ADDRESS: "東京都",
      LEGAL_CONTACT_EMAIL: "support@example.com",
    };

    expect(() =>
      readiness.buildStagingSecretPayload(source, {
        baseUrl: "https://omoide-ehon-staging.example.com",
        randomSecret: () => "x".repeat(48),
      })
    ).toThrow(/workers\.dev/);

    expect(() =>
      readiness.buildStagingSecretPayload(source, {
        baseUrl: "https://omoide-ehon-staging.globalbunny.workers.dev",
        randomSecret: () => "x".repeat(48),
      })
    ).toThrow(/test-mode Stripe/);
  });

  describe("production bootstrap secret payload", () => {
    function productionSource(overrides: Record<string, string> = {}) {
      return {
        GEMINI_API_KEY: "gemini-secret",
        STRIPE_SECRET_KEY: "sk_live_secret",
        STRIPE_WEBHOOK_SECRET: "whsec_secret",
        STRIPE_PRICE_LIGHT: "price_light",
        STRIPE_PRICE_STANDARD: "price_standard",
        STRIPE_PRICE_PREMIUM: "price_premium",
        LEGAL_SELLER_NAME: "販売者",
        LEGAL_OPERATOR_NAME: "運営者",
        LEGAL_ADDRESS: "東京都",
        LEGAL_CONTACT_EMAIL: "support@omoidana.com",
        RESEND_API_KEY: "re_secret",
        EMAIL_FROM: "おもいだな <noreply@omoidana.com>",
        OPENAI_API_KEY: "must-not-upload",
        ...overrides,
      };
    }
    const uniqueSecret = (name: string) => `${name}-`.padEnd(48, "x");

    it("builds every production secret with the custom-domain origin and fresh owner secrets", () => {
      const payload = readiness.buildProductionSecretPayload(productionSource(), {
        domain: "https://omoidana.com",
        randomSecret: uniqueSecret,
      });

      expect(payload.NEXT_PUBLIC_BASE_URL).toBe("https://omoidana.com");
      expect(payload.NEXT_PUBLIC_SITE_URL).toBe("https://omoidana.com");
      expect(payload.SUPPORT_MONITORING_OWNER).toBe("support@omoidana.com");
      expect(payload.CRON_SECRET).toHaveLength(48);
      expect(payload).not.toHaveProperty("OPENAI_API_KEY");
      expect(readiness.missingRemoteSecrets(Object.keys(payload), "production")).toEqual([]);
      expect(Object.keys(payload)).toHaveLength(21);
    });

    it("rejects test Stripe keys, workers.dev origins, placeholders, and reused secrets", () => {
      const options = { domain: "https://omoidana.com", randomSecret: uniqueSecret };
      expect(() =>
        readiness.buildProductionSecretPayload(
          productionSource({ STRIPE_SECRET_KEY: "sk_test_secret" }),
          options
        )
      ).toThrow(/live-mode Stripe/);
      expect(() =>
        readiness.buildProductionSecretPayload(productionSource(), {
          ...options,
          domain: "https://omoide-ehon-staging.globalbunny.workers.dev",
        })
      ).toThrow(/custom-domain/);
      expect(() =>
        readiness.buildProductionSecretPayload(
          productionSource({ EMAIL_FROM: "noreply@example.com" }),
          options
        )
      ).toThrow(/placeholder/);
      expect(() =>
        readiness.buildProductionSecretPayload(productionSource({ RESEND_API_KEY: "" }), options)
      ).toThrow(/RESEND_API_KEY/);
      expect(() =>
        readiness.buildProductionSecretPayload(productionSource(), {
          ...options,
          randomSecret: () => "x".repeat(48),
        })
      ).toThrow(/independent/);
    });
  });
});
