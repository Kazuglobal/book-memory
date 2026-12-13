import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readiness = await import("../../scripts/lib/cloudflare-release-readiness.mjs");

function validConfig() {
  const baseSecrets = [
    "GEMINI_API_KEY",
    "VERTEX_IMAGE_SERVICE_ACCOUNT_JSON",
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
    "TURNSTILE_SITE_KEY",
    "TURNSTILE_SECRET",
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
        vars: { ...shared.vars, DEPLOYMENT_TIER: "production", EMAIL_DRIVER: "cloudflare" },
        secrets: { required: [...baseSecrets, "EMAIL_FROM"] },
        send_email: [{ name: "EMAIL" }],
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
    config.env.production.send_email = [];
    config.env.production.secrets.required = config.env.production.secrets.required.filter(
      (name: string) => name !== "EMAIL_FROM"
    );

    expect(
      readiness.validateReleaseConfig(config, "production", {
        domain: "https://ehon.example.com",
      })
    ).toEqual(
      expect.arrayContaining([
        "env.production DB database_id must be a real D1 UUID",
        "env.production requires the EMAIL send_email binding",
        "env.production.secrets.required is missing EMAIL_FROM",
        "env.production.routes must contain exactly one custom_domain route",
      ])
    );
  });

  it("rejects destination-restricted send_email bindings in production and still validates resend mode", () => {
    const restricted = validConfig();
    restricted.env.production.send_email = [
      { name: "EMAIL", destination_address: "ops@example.com" },
    ] as unknown as Array<{ name: string }>;

    expect(
      readiness.validateReleaseConfig(restricted, "production", {
        domain: "https://ehon.example.com",
      })
    ).toContain(
      "env.production EMAIL send_email binding must not restrict destination addresses"
    );

    const emptyAllowlist = validConfig();
    emptyAllowlist.env.production.send_email = [
      { name: "EMAIL", allowed_destination_addresses: [] },
    ] as unknown as Array<{ name: string }>;
    expect(
      readiness.validateReleaseConfig(emptyAllowlist, "production", {
        domain: "https://ehon.example.com",
      })
    ).toContain(
      "env.production EMAIL send_email binding must not restrict destination addresses"
    );

    const resendConfig = validConfig();
    resendConfig.env.production.vars.EMAIL_DRIVER = "resend";
    resendConfig.env.production.send_email = [];
    expect(
      readiness.validateReleaseConfig(resendConfig, "production", {
        domain: "https://ehon.example.com",
      })
    ).toContain("env.production.secrets.required is missing RESEND_API_KEY");

    resendConfig.env.production.secrets.required.push("RESEND_API_KEY");
    expect(
      readiness.validateReleaseConfig(resendConfig, "production", {
        domain: "https://ehon.example.com",
      })
    ).toEqual([]);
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
    expect(
      readiness.missingRemoteSecrets(present, "production", { emailDriver: "cloudflare" })
    ).toEqual([]);
    expect(
      readiness.missingRemoteSecrets(present, "production", { emailDriver: "resend" })
    ).toEqual(["RESEND_API_KEY"]);
    expect(() =>
      readiness.missingRemoteSecrets(present, "production", { emailDriver: "smtp" })
    ).toThrow("Unsupported emailDriver");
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
      VERTEX_IMAGE_SERVICE_ACCOUNT_JSON: "test-service-account",
      STRIPE_SECRET_KEY: "sk_test_secret",
      STRIPE_WEBHOOK_SECRET: "whsec_secret",
      STRIPE_PRICE_LIGHT: "price_light",
      STRIPE_PRICE_STANDARD: "price_standard",
      STRIPE_PRICE_PREMIUM: "price_premium",
      LEGAL_SELLER_NAME: "販売者",
      LEGAL_OPERATOR_NAME: "運営者",
      LEGAL_ADDRESS: "東京都",
      LEGAL_CONTACT_EMAIL: "support@example.com",
      TURNSTILE_SITE_KEY: "0x4AAAAAAAstagingSiteKey",
      TURNSTILE_SECRET: "0x4AAAAAAAstagingSecret",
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
    expect(payload.VERTEX_IMAGE_SERVICE_ACCOUNT_JSON).toBe(source.VERTEX_IMAGE_SERVICE_ACCOUNT_JSON);
    expect(Object.keys(payload)).toHaveLength(22);
  });

  it("rejects live Stripe credentials and an unrelated staging hostname", () => {
    const source = {
      GEMINI_API_KEY: "gemini-secret",
      VERTEX_IMAGE_SERVICE_ACCOUNT_JSON: "test-service-account",
      STRIPE_SECRET_KEY: "sk_live_secret",
      STRIPE_WEBHOOK_SECRET: "whsec_secret",
      STRIPE_PRICE_LIGHT: "price_light",
      STRIPE_PRICE_STANDARD: "price_standard",
      STRIPE_PRICE_PREMIUM: "price_premium",
      LEGAL_SELLER_NAME: "販売者",
      LEGAL_OPERATOR_NAME: "運営者",
      LEGAL_ADDRESS: "東京都",
      LEGAL_CONTACT_EMAIL: "support@example.com",
      TURNSTILE_SITE_KEY: "0x4AAAAAAAstagingSiteKey",
      TURNSTILE_SECRET: "0x4AAAAAAAstagingSecret",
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

  it("lists manual production cutover gates for Cloudflare Email Service including unverified external recipients", () => {
    const checks = readiness.manualProductionEmailChecks("production", {
      emailDriver: "cloudflare",
      domain: "https://omoidana.com",
    });
    expect(checks.length).toBeGreaterThanOrEqual(3);
    expect(checks.join("\n")).toMatch(/Workers Paid/i);
    expect(checks.join("\n")).toMatch(/omoidana\.com/i);
    expect(checks.join("\n")).toMatch(/unverified external/i);

    expect(
      readiness.manualProductionEmailChecks("production", { emailDriver: "resend" })
    ).toEqual([]);
    expect(
      readiness.manualProductionEmailChecks("staging", { emailDriver: "cloudflare" })
    ).toEqual([]);
  });

  it("fails closed on pending or incomplete production Cloudflare email cutover evidence", async () => {
    const repoEvidence = await readFile(
      path.resolve("docs/operations/external-release-evidence.md"),
      "utf8"
    );
    const repoErrors = readiness.validateProductionEmailCutoverEvidence(repoEvidence, "production", {
      emailDriver: "cloudflare",
      domain: "https://omoidana.com",
    });
    expect(repoErrors.length).toBeGreaterThan(0);

    // Status: verified in an unrelated section OR smuggled inside Evidence must not satisfy the header status gate.
    const wrongSection = `
## Other Section

Status: verified

## Production Email Delivery (Cloudflare Email Service)

Status: pending

Evidence:

- Workers Paid plan: Active on account 123
- Sending domain: omoidana.com SPF/DKIM/DMARC verified
- Unverified external recipient recovery delivery: Delivered to external test inbox
Status: verified
`;
    expect(
      readiness.validateProductionEmailCutoverEvidence(wrongSection, "production", {
        emailDriver: "cloudflare",
        domain: "https://omoidana.com",
      })
    ).toEqual(expect.arrayContaining([expect.stringMatching(/Status: verified/i)]));

    // Template lines under Required evidence must not satisfy Evidence, and spoofed domains must fail.
    const spoofedDomain = `
## Production Email Delivery (Cloudflare Email Service)

Status: verified

Required evidence:

- Workers Paid plan: confirm active
- Sending domain: omoidana.com
- Unverified external recipient recovery delivery: deliver recovery link

Evidence:

- Workers Paid plan: Active on Cloudflare account 64a7afb6120cc316b618480f4a17cc21 (invoice #2026-11)
- Sending domain: omoidana.com.evil.test (SPF/DKIM/DMARC verified)
- Unverified external recipient recovery delivery: <pending>
`;
    const spoofedErrors = readiness.validateProductionEmailCutoverEvidence(
      spoofedDomain,
      "production",
      {
        emailDriver: "cloudflare",
        domain: "https://omoidana.com",
      }
    );
    expect(spoofedErrors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Sending domain/i),
        expect.stringMatching(/Unverified external recipient/i),
      ])
    );

    // Complete verified evidence passes cleanly (and subdomains of the production domain are allowed).
    const verified = `
## Production Email Delivery (Cloudflare Email Service)

Status: verified

Evidence:

- Workers Paid plan: Confirmed active on Cloudflare account 64a7afb6120cc316b618480f4a17cc21 (2026-11-29 dashboard check)
- Sending domain: mail.omoidana.com onboarded via wrangler email sending list (SPF/DKIM/DMARC verified)
- Unverified external recipient recovery delivery: 2026-11-29T02:00Z recovery email delivered via /api/books/recover to an unverified Gmail inbox not listed in Cloudflare Destination Addresses (message accepted and link opened)
`;
    expect(
      readiness.validateProductionEmailCutoverEvidence(verified, "production", {
        emailDriver: "cloudflare",
        domain: "https://omoidana.com",
      })
    ).toEqual([]);

    // Non-cloudflare or staging tiers are not gated by Cloudflare Email Service production evidence.
    expect(
      readiness.validateProductionEmailCutoverEvidence(repoEvidence, "production", {
        emailDriver: "resend",
        domain: "https://omoidana.com",
      })
    ).toEqual([]);
    expect(
      readiness.validateProductionEmailCutoverEvidence(repoEvidence, "staging", {
        emailDriver: "console",
      })
    ).toEqual([]);
  });

  it("wires the fail-closed production release preflight into npm run deploy:production before deploy", async () => {
    const pkg = JSON.parse(await readFile(path.resolve("package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    const deployProd = pkg.scripts["deploy:production"] ?? "";
    const preflightIndex = deployProd.indexOf(
      "node scripts/check-cloudflare-release-readiness.mjs --tier production"
    );
    const deployIndex = deployProd.indexOf("opennextjs-cloudflare deploy");

    expect(preflightIndex).toBeGreaterThanOrEqual(0);
    expect(deployIndex).toBeGreaterThan(preflightIndex);
    expect(deployProd).not.toContain("--local-only");
    expect(deployProd).toMatch(/--domain\s+https:\/\/omoidana\.com\b/);
  });
});

describe("Turnstile keys are a release requirement", () => {
  it.each(["staging", "production"])("%s requires both Worker secrets", async (tier) => {
    const { readFileSync } = await import("node:fs");
    const { stripJsonComments, validateReleaseConfig } = await import(
      "../../scripts/lib/cloudflare-release-readiness.mjs"
    );
    const config = JSON.parse(stripJsonComments(readFileSync("wrangler.jsonc", "utf8")));
    for (const name of ["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET"]) {
      expect(config.env[tier].secrets.required).toContain(name);
      const broken = structuredClone(config);
      broken.env[tier].secrets.required = broken.env[tier].secrets.required.filter(
        (entry: string) => entry !== name
      );
      expect(validateReleaseConfig(broken, tier)).toContain(
        `env.${tier}.secrets.required is missing ${name}`
      );
    }
  });
});
