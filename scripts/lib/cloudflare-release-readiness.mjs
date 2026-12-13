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

const RESEND_SECRETS = ["RESEND_API_KEY", "EMAIL_FROM"];
const CLOUDFLARE_EMAIL_SECRETS = ["EMAIL_FROM"];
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
  "VERTEX_IMAGE_SERVICE_ACCOUNT_JSON",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_LIGHT",
  "STRIPE_PRICE_STANDARD",
  "STRIPE_PRICE_PREMIUM",
  "LEGAL_SELLER_NAME",
  "LEGAL_OPERATOR_NAME",
  "LEGAL_ADDRESS",
  "LEGAL_CONTACT_EMAIL",
  "TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET",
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

function requiredSecretNames(tier, emailDriver, { strict = false } = {}) {
  const effectiveDriver =
    typeof emailDriver === "string" && emailDriver.trim()
      ? emailDriver.trim().toLowerCase()
      : tier === "production"
        ? "cloudflare"
        : "console";
  if (effectiveDriver === "resend") {
    return [...BASE_REQUIRED_SECRETS, ...RESEND_SECRETS];
  }
  if (effectiveDriver === "cloudflare") {
    return [...BASE_REQUIRED_SECRETS, ...CLOUDFLARE_EMAIL_SECRETS];
  }
  if (effectiveDriver === "console") {
    return tier === "production"
      ? [...BASE_REQUIRED_SECRETS, ...CLOUDFLARE_EMAIL_SECRETS]
      : [...BASE_REQUIRED_SECRETS];
  }
  if (strict) {
    throw new Error(`Unsupported emailDriver: ${effectiveDriver}`);
  }
  return tier === "production"
    ? [...BASE_REQUIRED_SECRETS, ...CLOUDFLARE_EMAIL_SECRETS]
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
  const emailDriver = String(vars.EMAIL_DRIVER ?? "").trim().toLowerCase();
  if (tier === "production" && emailDriver !== "cloudflare" && emailDriver !== "resend") {
    errors.push("env.production.vars.EMAIL_DRIVER must be cloudflare or resend");
  }
  if (
    tier === "staging" &&
    emailDriver !== "console" &&
    emailDriver !== "cloudflare" &&
    emailDriver !== "resend"
  ) {
    errors.push("env.staging.vars.EMAIL_DRIVER must be console, cloudflare, or resend");
  }
  if (emailDriver === "cloudflare") {
    const emailBinding = Array.isArray(environment.send_email)
      ? environment.send_email.find((binding) => binding?.name === "EMAIL")
      : null;
    if (!emailBinding) {
      errors.push(`env.${tier} requires the EMAIL send_email binding`);
    } else if (
      tier === "production" &&
      (emailBinding.destination_address !== undefined ||
        emailBinding.allowed_destination_addresses !== undefined)
    ) {
      errors.push(
        "env.production EMAIL send_email binding must not restrict destination addresses"
      );
    }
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
  for (const name of requiredSecretNames(tier, emailDriver)) {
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

export function missingRemoteSecrets(payload, tier, options = {}) {
  const present = new Set(
    (Array.isArray(payload) ? payload : payload?.secrets ?? [])
      .map((entry) => (typeof entry === "string" ? entry : entry?.name))
      .filter(Boolean)
  );
  return requiredSecretNames(tier, options.emailDriver, { strict: true }).filter(
    (name) => !present.has(name)
  );
}

export function expectedReleaseResources(tier) {
  const expected = EXPECTED_RESOURCES[tier];
  if (!expected) throw new Error("tier must be staging or production");
  return { ...expected };
}

const EMAIL_CUTOVER_SECTION_HEADING =
  "## Production Email Delivery (Cloudflare Email Service)";
const PLACEHOLDER_EVIDENCE_RE =
  /^(?:pending|tbd|todo|n\/a|none|unverified|unknown|placeholder)\b/i;
const HOSTNAME_TOKEN_RE =
  /(?<![a-z0-9.-])([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)(?![a-z0-9.-])/gi;

function effectiveEmailDriver(tier, emailDriver) {
  return typeof emailDriver === "string" && emailDriver.trim()
    ? emailDriver.trim().toLowerCase()
    : tier === "production"
      ? "cloudflare"
      : "console";
}

function isConcreteEvidenceValue(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return false;
  if (/<[^>]+>/.test(trimmed)) return false;
  if (PLACEHOLDER_EVIDENCE_RE.test(trimmed)) return false;
  return true;
}

function mentionsApprovedDomain(value, expectedDomain) {
  if (!expectedDomain) return true;
  const allowed = [expectedDomain];
  if (expectedDomain.startsWith("www.") && expectedDomain.length > 4) {
    allowed.push(expectedDomain.slice(4));
  }
  const matches = String(value ?? "").toLowerCase().match(HOSTNAME_TOKEN_RE) ?? [];
  return matches.some((token) =>
    allowed.some((domain) => token === domain || token.endsWith(`.${domain}`))
  );
}

function extractMarkdownSection(markdown, headingLine) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const startIndex = lines.findIndex((line) => line.trim() === headingLine);
  if (startIndex === -1) return null;
  let endIndex = lines.length;
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    if (/^##\s+/.test(lines[index])) {
      endIndex = index;
      break;
    }
  }
  return lines.slice(startIndex + 1, endIndex).join("\n");
}

function extractSectionStatus(sectionBody) {
  const lines = sectionBody.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^(?:Required evidence|Evidence):/i.test(line)) {
      break;
    }
    const match = /^Status:\s*(.+)$/i.exec(line);
    if (match) {
      return match[1].trim().toLowerCase();
    }
  }
  return "";
}

function extractEvidenceFields(sectionBody) {
  const lines = sectionBody.split(/\r?\n/);
  const evidenceStart = lines.findIndex((line) => /^Evidence:\s*$/i.test(line.trim()));
  if (evidenceStart === -1) return null;
  const fields = new Map();
  for (let index = evidenceStart + 1; index < lines.length; index += 1) {
    const line = lines[index].trim();
    const match = /^-\s*\*{0,2}([^:*]+?)\*{0,2}:\s*(.*)$/.exec(line);
    if (match) {
      fields.set(match[1].trim().toLowerCase(), match[2].trim());
    }
  }
  return fields;
}

export function manualProductionEmailChecks(tier, options = {}) {
  if (tier !== "production") return [];
  if (effectiveEmailDriver(tier, options.emailDriver) !== "cloudflare") return [];
  const expectedDomain = normalizeDomain(options.domain);
  const domainHint = expectedDomain || "<approved-domain>";
  return [
    "Verify Cloudflare Workers Paid plan is active on the target account (Workers Free limits Email Service sends to Verified Destination Addresses and rejects arbitrary buyers with E_RECIPIENT_PLAN_RESTRICTED).",
    `Verify sending domain matching EMAIL_FROM (${domainHint}) is onboarded to Cloudflare Email Sending (npx wrangler email sending list) with SPF, DKIM, and DMARC verified.`,
    "Send a live recovery email from the deployed production/preview Worker to an unverified external recipient address (NOT listed in Cloudflare Email Routing > Destination Addresses) and record all three results under '## Production Email Delivery (Cloudflare Email Service)' in docs/operations/external-release-evidence.md with 'Status: verified'.",
  ];
}

export function validateProductionEmailCutoverEvidence(markdown, tier, options = {}) {
  if (tier !== "production") return [];
  if (effectiveEmailDriver(tier, options.emailDriver) !== "cloudflare") return [];

  const errors = [];
  const section = extractMarkdownSection(markdown, EMAIL_CUTOVER_SECTION_HEADING);
  if (section === null) {
    return [
      `external-release-evidence.md is missing "${EMAIL_CUTOVER_SECTION_HEADING}"`,
    ];
  }

  if (extractSectionStatus(section) !== "verified") {
    errors.push(
      `Cloudflare Email Service production cutover section must be marked "Status: verified" before cutover`
    );
  }

  const fields = extractEvidenceFields(section);
  if (!fields) {
    errors.push(
      `Cloudflare Email Service production cutover section is missing an "Evidence:" block`
    );
    return errors;
  }

  const workersPaid = fields.get("workers paid plan");
  if (!isConcreteEvidenceValue(workersPaid)) {
    errors.push(
      'Production email cutover evidence is missing concrete confirmation for "Workers Paid plan"'
    );
  }

  const expectedDomain = normalizeDomain(options.domain);
  const sendingDomain = fields.get("sending domain");
  if (!isConcreteEvidenceValue(sendingDomain)) {
    errors.push(
      'Production email cutover evidence is missing concrete confirmation for "Sending domain"'
    );
  } else if (expectedDomain && !mentionsApprovedDomain(sendingDomain, expectedDomain)) {
    errors.push(
      `Production email cutover evidence "Sending domain" must reference ${expectedDomain} (or a subdomain of it)`
    );
  }

  const unverifiedRecipient = fields.get("unverified external recipient recovery delivery");
  if (!isConcreteEvidenceValue(unverifiedRecipient)) {
    errors.push(
      'Production email cutover evidence is missing concrete confirmation for "Unverified external recipient recovery delivery"'
    );
  }

  return errors;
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

  // A deployed Worker refuses Cloudflare's test keys (their reply carries no
  // matching hostname), so uploading them would only disable the free book.
  for (const name of ["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET"]) {
    if (/^[123]x0{10,}/.test(payload[name])) {
      throw new Error(`staging requires a real Turnstile key for ${name}, not a test key`);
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
