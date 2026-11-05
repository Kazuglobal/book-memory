const ZERO_D1_ID = "00000000-0000-0000-0000-000000000000";

const EXPECTED_RESOURCES = {
  staging: {
    workerName: "omoide-ehon-staging",
    databaseName: "omoide-ehon-staging-db",
    bucketName: "omoide-ehon-staging-assets",
    queueName: "omoide-ehon-staging-book-generation",
    workersDev: true,
  },
  production: {
    workerName: "omoide-ehon",
    databaseName: "omoide-ehon-production-db",
    bucketName: "omoide-ehon-production-assets",
    queueName: "omoide-ehon-production-book-generation",
    workersDev: false,
  },
};

const BASE_REQUIRED_SECRETS = [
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

const PRODUCTION_ONLY_SECRETS = ["RESEND_API_KEY", "EMAIL_FROM"];
const EXPECTED_CRONS = ["0 3 * * *", "0 4 * * 1", "*/10 * * * *", "30 3 * * *"];
const STAGING_GENERATED_SECRETS = [
  "BOOK_OWNER_SECRET",
  "INTERVIEW_OWNER_SECRET",
  "BOOK_ENGAGEMENT_SECRET",
  "BOOK_RECOVERY_SECRET",
  "SHELF_OWNER_SECRET",
  "CRON_SECRET",
];
const STAGING_SOURCE_SECRETS = [
  "GEMINI_API_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_LIGHT",
  "STRIPE_PRICE_STANDARD",
  "STRIPE_PRICE_PREMIUM",
  "LEGAL_SELLER_NAME",
  "LEGAL_OPERATOR_NAME",
  "LEGAL_ADDRESS",
  "LEGAL_CONTACT_EMAIL",
];

export function stripJsonComments(source) {
  let output = "";
  let state = "normal";
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];

    if (state === "string") {
      output += character;
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        state = "normal";
      }
      continue;
    }

    if (state === "line-comment") {
      if (character === "\n" || character === "\r") {
        output += character;
        state = "normal";
      } else {
        output += " ";
      }
      continue;
    }

    if (state === "block-comment") {
      if (character === "*" && next === "/") {
        output += "  ";
        index += 1;
        state = "normal";
      } else {
        output += character === "\n" || character === "\r" ? character : " ";
      }
      continue;
    }

    if (character === '"') {
      output += character;
      state = "string";
    } else if (character === "/" && next === "/") {
      output += "  ";
      index += 1;
      state = "line-comment";
    } else if (character === "/" && next === "*") {
      output += "  ";
      index += 1;
      state = "block-comment";
    } else {
      output += character;
    }
  }

  if (state === "block-comment") {
    throw new Error("wrangler.jsonc contains an unterminated block comment");
  }
  return output;
}

export function parseWranglerConfig(source) {
  return JSON.parse(stripJsonComments(source));
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value ?? "")
  );
}

function normalizeDomain(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return "";
  try {
    const parsed = new URL(raw.includes("://") ? raw : `https://${raw}`);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.port ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      return "";
    }
    return parsed.hostname;
  } catch {
    return "";
  }
}

function requiredSecretNames(tier) {
  return tier === "production"
    ? [...BASE_REQUIRED_SECRETS, ...PRODUCTION_ONLY_SECRETS]
    : [...BASE_REQUIRED_SECRETS];
}

export function validateReleaseConfig(config, tier, options = {}) {
  const expected = EXPECTED_RESOURCES[tier];
  if (!expected) throw new Error("tier must be staging or production");

  const errors = [];
  const environment = config?.env?.[tier];
  if (!environment || typeof environment !== "object") {
    return [`wrangler.jsonc is missing env.${tier}`];
  }

  if (environment.name !== expected.workerName) {
    errors.push(`env.${tier}.name must be ${expected.workerName}`);
  }
  if (environment.workers_dev !== expected.workersDev) {
    errors.push(`env.${tier}.workers_dev must be ${expected.workersDev}`);
  }

  const vars = environment.vars ?? {};
  if (vars.DEPLOYMENT_PLATFORM !== "cloudflare") {
    errors.push(`env.${tier}.vars.DEPLOYMENT_PLATFORM must be cloudflare`);
  }
  if (vars.DEPLOYMENT_TIER !== tier) {
    errors.push(`env.${tier}.vars.DEPLOYMENT_TIER must be ${tier}`);
  }
  if (vars.BOOK_STORAGE_DRIVER !== "r2") {
    errors.push(`env.${tier}.vars.BOOK_STORAGE_DRIVER must be r2`);
  }
  if (vars.RATELIMIT_TRUSTED_PROXY !== "cloudflare") {
    errors.push(`env.${tier}.vars.RATELIMIT_TRUSTED_PROXY must be cloudflare`);
  }
  if (vars.CSP_MODE !== "enforce") {
    errors.push(`env.${tier}.vars.CSP_MODE must be enforce`);
  }
  if (tier === "production" && vars.EMAIL_DRIVER !== "resend") {
    errors.push("env.production.vars.EMAIL_DRIVER must be resend");
  }

  const d1 = Array.isArray(environment.d1_databases)
    ? environment.d1_databases.find((binding) => binding?.binding === "DB")
    : null;
  if (!d1) {
    errors.push(`env.${tier} requires the DB D1 binding`);
  } else {
    if (d1.database_name !== expected.databaseName) {
      errors.push(`env.${tier} DB name must be ${expected.databaseName}`);
    }
    if (d1.database_id === ZERO_D1_ID || !isUuid(d1.database_id)) {
      errors.push(`env.${tier} DB database_id must be a real D1 UUID`);
    }
    if (d1.migrations_dir !== "migrations") {
      errors.push(`env.${tier} DB migrations_dir must be migrations`);
    }
  }

  const r2 = Array.isArray(environment.r2_buckets)
    ? environment.r2_buckets.find((binding) => binding?.binding === "BOOK_ASSETS")
    : null;
  if (!r2) {
    errors.push(`env.${tier} requires the BOOK_ASSETS R2 binding`);
  } else if (r2.bucket_name !== expected.bucketName) {
    errors.push(`env.${tier} R2 bucket must be ${expected.bucketName}`);
  }

  const queues = environment.queues ?? {};
  const producer = Array.isArray(queues.producers)
    ? queues.producers.find((binding) => binding?.binding === "BOOK_GENERATION_QUEUE")
    : null;
  if (!producer) {
    errors.push(`env.${tier} requires the BOOK_GENERATION_QUEUE producer binding`);
  } else if (producer.queue !== expected.queueName) {
    errors.push(`env.${tier} BOOK_GENERATION_QUEUE must target ${expected.queueName}`);
  }
  const consumer = Array.isArray(queues.consumers)
    ? queues.consumers.find((entry) => entry?.queue === expected.queueName)
    : null;
  if (!consumer) {
    errors.push(`env.${tier} requires a consumer for ${expected.queueName}`);
  } else if (
    consumer.max_batch_size !== 1 ||
    consumer.max_retries !== 5 ||
    consumer.max_concurrency !== 1 ||
    consumer.dead_letter_queue !== `${expected.queueName}-dlq`
  ) {
    errors.push(
      `env.${tier} queue consumer must use batch_size=1, max_retries=5, max_concurrency=1, and the tier DLQ`
    );
  }

  const required = new Set(environment.secrets?.required ?? []);
  for (const name of requiredSecretNames(tier)) {
    if (!required.has(name)) errors.push(`env.${tier}.secrets.required is missing ${name}`);
  }

  const crons = environment.triggers?.crons ?? [];
  if (JSON.stringify(crons) !== JSON.stringify(EXPECTED_CRONS)) {
    errors.push(
      `env.${tier}.triggers.crons must be exactly the ${EXPECTED_CRONS.length} approved schedules in order: ${EXPECTED_CRONS.join(", ")}`
    );
  }
  if (environment.observability?.enabled !== true) {
    errors.push(`env.${tier}.observability.enabled must be true`);
  }

  if (tier === "production") {
    const expectedDomain = normalizeDomain(options.domain);
    if (!expectedDomain) {
      errors.push("production preflight requires --domain with the approved HTTPS hostname");
    }
    const customDomainRoutes = Array.isArray(environment.routes)
      ? environment.routes.filter((route) => route?.custom_domain === true)
      : [];
    if (customDomainRoutes.length !== 1) {
      errors.push("env.production.routes must contain exactly one custom_domain route");
    } else if (expectedDomain && normalizeDomain(customDomainRoutes[0].pattern) !== expectedDomain) {
      errors.push(`env.production custom-domain route must be ${expectedDomain}`);
    }
  }

  return errors;
}

export function missingRemoteSecrets(payload, tier) {
  const present = new Set(
    (Array.isArray(payload) ? payload : payload?.secrets ?? [])
      .map((entry) => (typeof entry === "string" ? entry : entry?.name))
      .filter(Boolean)
  );
  return requiredSecretNames(tier).filter((name) => !present.has(name));
}

export function expectedReleaseResources(tier) {
  const expected = EXPECTED_RESOURCES[tier];
  if (!expected) throw new Error("tier must be staging or production");
  return { ...expected };
}

export function buildStagingSecretPayload(source, options = {}) {
  const rawBaseUrl = String(options.baseUrl ?? "").trim();
  let baseUrl;
  try {
    const parsed = new URL(rawBaseUrl);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.port ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash ||
      !/^omoide-ehon-staging\.[a-z0-9-]+\.workers\.dev$/i.test(parsed.hostname)
    ) {
      throw new Error("invalid staging URL");
    }
    baseUrl = parsed.origin;
  } catch {
    throw new Error(
      "staging base URL must be the HTTPS omoide-ehon-staging.<account>.workers.dev origin"
    );
  }

  /** @type {Record<string, string>} */
  const payload = {};
  for (const name of STAGING_SOURCE_SECRETS) {
    const value = String(source?.[name] ?? "").trim();
    if (!value) throw new Error(`.env.local is missing ${name}`);
    payload[name] = value;
  }
  if (!payload.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
    throw new Error("staging requires a test-mode Stripe secret key");
  }
  if (!payload.STRIPE_WEBHOOK_SECRET.startsWith("whsec_")) {
    throw new Error("staging requires a Stripe webhook signing secret");
  }
  for (const name of ["STRIPE_PRICE_LIGHT", "STRIPE_PRICE_STANDARD", "STRIPE_PRICE_PREMIUM"]) {
    if (!payload[name].startsWith("price_")) {
      throw new Error(`staging requires a Stripe Price ID for ${name}`);
    }
  }

  const randomSecret = options.randomSecret;
  if (typeof randomSecret !== "function") {
    throw new Error("randomSecret generator is required");
  }
  for (const name of STAGING_GENERATED_SECRETS) {
    const value = String(randomSecret(name));
    if (value.length < 32) throw new Error(`${name} must be at least 32 characters`);
    payload[name] = value;
  }

  payload.NEXT_PUBLIC_BASE_URL = baseUrl;
  payload.NEXT_PUBLIC_SITE_URL = baseUrl;
  payload.SUPPORT_MONITORING_OWNER = String(
    options.monitoringOwner ?? source?.SUPPORT_MONITORING_OWNER ?? payload.LEGAL_CONTACT_EMAIL
  ).trim();
  if (!payload.SUPPORT_MONITORING_OWNER) {
    throw new Error("SUPPORT_MONITORING_OWNER is required");
  }
  return payload;
}

const PRODUCTION_SOURCE_SECRETS = [
  ...STAGING_SOURCE_SECRETS,
  "RESEND_API_KEY",
  "EMAIL_FROM",
];
const PLACEHOLDER_PATTERN = /replace|placeholder|example|changeme|your[-_ ]/i;

/**
 * Builds the complete first-deploy secret payload for the production Worker.
 * Ownership/cron secrets are always freshly generated so production never
 * reuses a staging or local value.
 */
export function buildProductionSecretPayload(source, options = {}) {
  const domain = normalizeDomain(options.domain);
  if (!domain || domain.endsWith(".workers.dev")) {
    throw new Error("production domain must be the approved HTTPS custom-domain origin");
  }
  const baseUrl = `https://${domain}`;

  /** @type {Record<string, string>} */
  const payload = {};
  for (const name of PRODUCTION_SOURCE_SECRETS) {
    const value = String(source?.[name] ?? "").trim();
    if (!value) throw new Error(`production env file is missing ${name}`);
    if (PLACEHOLDER_PATTERN.test(value)) {
      throw new Error(`${name} still looks like a placeholder value`);
    }
    payload[name] = value;
  }
  if (!/^(sk|rk)_live_/.test(payload.STRIPE_SECRET_KEY)) {
    throw new Error("production requires a live-mode Stripe secret key (sk_live_ or rk_live_)");
  }
  if (!payload.STRIPE_WEBHOOK_SECRET.startsWith("whsec_")) {
    throw new Error("production requires a Stripe webhook signing secret");
  }
  for (const name of ["STRIPE_PRICE_LIGHT", "STRIPE_PRICE_STANDARD", "STRIPE_PRICE_PREMIUM"]) {
    if (!payload[name].startsWith("price_")) {
      throw new Error(`production requires a Stripe Price ID for ${name}`);
    }
  }
  if (!payload.LEGAL_CONTACT_EMAIL.includes("@")) {
    throw new Error("LEGAL_CONTACT_EMAIL must be an email address");
  }
  if (!payload.EMAIL_FROM.includes("@")) {
    throw new Error("EMAIL_FROM must contain a sender email address");
  }

  const randomSecret = options.randomSecret;
  if (typeof randomSecret !== "function") {
    throw new Error("randomSecret generator is required");
  }
  const generated = new Set();
  for (const name of STAGING_GENERATED_SECRETS) {
    const value = String(randomSecret(name));
    if (value.length < 32) throw new Error(`${name} must be at least 32 characters`);
    if (generated.has(value)) throw new Error(`${name} must be independent of other secrets`);
    generated.add(value);
    payload[name] = value;
  }

  payload.NEXT_PUBLIC_BASE_URL = baseUrl;
  payload.NEXT_PUBLIC_SITE_URL = baseUrl;
  payload.SUPPORT_MONITORING_OWNER = String(
    options.monitoringOwner ?? source?.SUPPORT_MONITORING_OWNER ?? payload.LEGAL_CONTACT_EMAIL
  ).trim();
  if (!payload.SUPPORT_MONITORING_OWNER || PLACEHOLDER_PATTERN.test(payload.SUPPORT_MONITORING_OWNER)) {
    throw new Error("SUPPORT_MONITORING_OWNER is required");
  }

  const missing = requiredSecretNames("production").filter((name) => !(name in payload));
  if (missing.length > 0) {
    throw new Error(`production payload is missing ${missing.join(", ")}`);
  }
  return payload;
}
