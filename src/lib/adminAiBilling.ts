import { jstDay } from "./aiUsage";
import { getCloudflareEnv } from "./cloudflare";
import type { AdminUsagePeriod } from "./adminUsageMetrics";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const BIGQUERY_ENDPOINT = "https://bigquery.googleapis.com/bigquery/v2/projects";
const BIGQUERY_SCOPE = "https://www.googleapis.com/auth/bigquery";
const DAY_MS = 86_400_000;
const REPORTING_LAG_DAYS = 3;
const MAX_BYTES_BILLED = "1073741824"; // Operator's dedicated query project can apply a smaller quota.
const MAX_FETCH_MS = 5000;
const CACHE_MS = 15 * 60_000;

export type AdminAiBilling = {
  available: boolean;
  source: "google-cloud-billing" | null;
  reason: "not_configured" | "unavailable" | "no_data" | null;
  currency: string | null;
  reportAt: string | null;
  coveredFrom: string | null;
  coveredThrough: string | null;
  period: {
    grossMinor: number;
    creditsMinor: number;
    netMinor: number;
    coveredFrom: string;
    coveredThrough: string;
  } | null;
};

type BillingBinding = { fetch: (input: string | Request, init?: RequestInit) => Promise<Response> };

type BillingAuth =
  | { kind: "federated"; binding: BillingBinding }
  | { kind: "service-account"; email: string; privateKey: string };

type BillingConfig = {
  table: string;
  queryProject: string;
  appProject: string;
  service: string;
  location: string;
  exportFrom: string;
  auth: BillingAuth;
};

type BillingCache = Map<string, { value: AdminAiBilling; expiresAt: number }>;
const cache: BillingCache = new Map();
const federatedCache = new WeakMap<BillingBinding, BillingCache>();

function empty(reason: AdminAiBilling["reason"]): AdminAiBilling {
  return {
    available: false, source: reason === "not_configured" ? null : "google-cloud-billing",
    reason, currency: null, reportAt: null, coveredFrom: null, coveredThrough: null, period: null,
  };
}

function getConfig(env: Record<string, unknown>): BillingConfig | null {
  const input = (name: string) => typeof env[name] === "string" ? env[name].trim() : "";
  if (input("OMO_IDANA_BILLING_PROJECT_EXCLUSIVE") !== "true") return null;
  const table = input("OMO_IDANA_BILLING_EXPORT_TABLE");
  const queryProject = input("OMO_IDANA_BILLING_QUERY_PROJECT");
  const appProject = input("OMO_IDANA_GEMINI_PROJECT");
  const service = input("OMO_IDANA_GEMINI_BILLING_SERVICE_ID");
  const location = input("OMO_IDANA_BILLING_LOCATION");
  const exportFrom = input("OMO_IDANA_BILLING_COVERAGE_START");

  const project = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
  const parts = table.split(".");
  if (parts.length !== 3 || !project.test(parts[0])
    || !/^[A-Za-z0-9_]{1,128}$/.test(parts[1])
    || !/^(gcp_billing_export_(resource_)?v1_[A-Fa-f0-9]{6}_[A-Fa-f0-9]{6}_[A-Fa-f0-9]{6}|omoidana_gemini_cost_export)$/.test(parts[2])
    || !project.test(queryProject) || !project.test(appProject)
    || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(service)
    || !/^[A-Za-z][A-Za-z0-9-]{1,31}$/.test(location)
    || !validDate(exportFrom)) return null;
  const common = { table, queryProject, appProject, service, location, exportFrom };
  const authMode = input("OMO_IDANA_BILLING_AUTH");
  if (authMode === "federated") {
    const binding = env.OMOIDANA_BILLING_GCP;
    if (!binding || typeof binding !== "object" ||
      !("fetch" in binding) || typeof binding.fetch !== "function") return null;
    return { ...common, auth: { kind: "federated", binding: binding as BillingBinding } };
  }
  if (authMode && authMode !== "service-account") return null;
  const keyJson = input("OMO_IDANA_BILLING_READER_JSON");
  if (!keyJson || keyJson.length > 16_384) return null;
  try {
    const key = JSON.parse(keyJson) as { type?: unknown; client_email?: unknown; private_key?: unknown };
    if (key?.type !== "service_account" || typeof key.client_email !== "string"
      || !/^[a-zA-Z0-9_.-]{1,100}@[a-zA-Z0-9-]{1,70}\.iam\.gserviceaccount\.com$/.test(key.client_email)
      || typeof key.private_key !== "string"
      || !/^-----BEGIN PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]+-----END PRIVATE KEY-----\s*$/.test(key.private_key))
      return null;
    return { ...common, auth: { kind: "service-account", email: key.client_email, privateKey: key.private_key } };
  } catch {
    return null;
  }
}

function validDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(text + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function b64Url(input: Uint8Array): string {
  let binary = "";
  for (const byte of input) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function tokenFor(config: Extract<BillingAuth, { kind: "service-account" }>): Promise<string> {
  const keyBytes = Uint8Array.from(atob(config.privateKey.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8", keyBytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const encode = (value: object) => b64Url(new TextEncoder().encode(JSON.stringify(value)));
  const iat = Math.floor(Date.now() / 1000);
  const signedText = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
    iss: config.email, scope: BIGQUERY_SCOPE, aud: TOKEN_URL, iat, exp: iat + 600,
  });
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signedText)
  ));
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: signedText + "." + b64Url(signature),
    }),
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(MAX_FETCH_MS),
  });
  if (!response.ok) throw new Error("Billing token unavailable");
  const { access_token: token } = await response.json() as { access_token?: unknown };
  if (typeof token !== "string" || !/^[A-Za-z0-9._~+\/=-]{1,4096}$/.test(token))
    throw new Error("Billing token unavailable");
  return token;
}

type BqResult = {
  jobComplete?: boolean;
  jobReference?: { projectId?: string; jobId?: string; location?: string };
  totalRows?: string;
  pageToken?: string;
  errors?: unknown[];
  rows?: Array<{ f?: Array<{ v?: unknown }> }>;
};

function minorFromDecimal(value: unknown, fractionDigits: number): number {
  if (typeof value !== "string" || !/^-?\d{1,15}(\.\d{1,9})?$/.test(value))
    throw new Error("Billing amount invalid");
  const [integer, decimal = ""] = value.replace(/^-/, "").split(".");
  const padded = decimal.padEnd(fractionDigits + 1, "0");
  const decimalPart = padded.slice(0, fractionDigits);
  const remainder = padded[fractionDigits];
  const abs = BigInt(integer + decimalPart) + (Number(remainder) >= 5 ? BigInt(1) : BigInt(0));
  const minor = Number(value.startsWith("-") ? -abs : abs);
  if (!Number.isSafeInteger(minor)) throw new Error("Billing amount invalid");
  return minor;
}

async function queryBilling(config: BillingConfig, start: string, end: string): Promise<AdminAiBilling> {
  const auth = config.auth;
  const endpoint = BIGQUERY_ENDPOINT + "/" + config.queryProject;
  const headers = new Headers({ "Content-Type": "application/json" });
  // Worker's binding adds authorization outside application memory. Do not
  // fall back to a key if federation fails, even if legacy config still exists.
  const send = auth.kind === "federated"
    ? (url: string, init: RequestInit) => auth.binding.fetch(url, init)
    : (url: string, init: RequestInit) => fetch(url, init);
  if (auth.kind === "service-account") {
    headers.set("Authorization", "Bearer " + await tokenFor(auth));
  }
  // Only a validated fixed table identifier is interpolated. All filtering
  // values are bound parameters; no caller-provided SQL or IDs can be queried.
  const query = "WITH amounts AS (SELECT currency,"
    + " SUM(CAST(cost AS NUMERIC)) AS gross,"
    + " SUM(COALESCE((SELECT SUM(CAST(c.amount AS NUMERIC)) FROM UNNEST(credits) c), NUMERIC '0')) AS applied,"
    + " MAX(export_time) AS export_through"
    + " FROM `" + config.table + "`"
    + " WHERE project.id = @appProject AND service.id = @service"
    + " AND cost_type IN ('regular', 'adjustment')"
    + " AND usage_start_time >= TIMESTAMP(@startDay, 'Asia/Tokyo')"
    + " AND usage_start_time < TIMESTAMP(DATE_ADD(@endDay, INTERVAL 1 DAY), 'Asia/Tokyo')"
    + " GROUP BY currency)"
    + " SELECT currency, CAST(gross AS STRING), CAST(applied AS STRING),"
    + " CAST(gross + applied AS STRING), FORMAT_TIMESTAMP('%FT%TZ', export_through, 'UTC')"
    + " FROM amounts LIMIT 2";
  const bind = (name: string, type: "STRING" | "DATE", value: string) => ({
    name, parameterType: { type }, parameterValue: { value },
  });
  const response = await send(endpoint + "/queries", {
    method: "POST", headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(MAX_FETCH_MS),
    body: JSON.stringify({
      query, useLegacySql: false, useQueryCache: true, timeoutMs: 3000, location: config.location,
      maximumBytesBilled: MAX_BYTES_BILLED, maxResults: 2, parameterMode: "NAMED",
      queryParameters: [
        bind("appProject", "STRING", config.appProject),
        bind("service", "STRING", config.service),
        bind("startDay", "DATE", start),
        bind("endDay", "DATE", end),
      ],
    }),
  });
  if (!response.ok) return empty("unavailable");
  let result = await response.json() as BqResult;
  if (!result.jobComplete && !result.errors?.length) {
    const job = result.jobReference;
    if (job?.projectId !== config.queryProject || !job.jobId || !/^[A-Za-z0-9_-]{1,1024}$/.test(job.jobId)
      || job.location?.toLowerCase() !== config.location.toLowerCase()) return empty("unavailable");
    const params = new URLSearchParams({ location: config.location, timeoutMs: "3000", maxResults: "2" });
    const followup = await send(endpoint + "/queries/" + job.jobId + "?" + params, {
      headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(MAX_FETCH_MS),
    });
    if (!followup.ok) return empty("unavailable");
    result = await followup.json() as BqResult;
  }
  if (!result.jobComplete || result.errors?.length || result.pageToken) return empty("unavailable");
  const rows = result.rows ?? [];
  if (!rows.length) return empty("no_data");
  if (rows.length !== 1 || result.totalRows !== "1") return empty("unavailable"); // No FX guesses.
  const [currency, gross, credits, net, reportAt] = rows[0].f?.map((cell) => cell.v) ?? [];
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)
    || typeof reportAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(reportAt)
    || !Number.isFinite(Date.parse(reportAt))) return empty("unavailable");
  const digits = new Intl.NumberFormat("ja-JP", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return {
    available: true, source: "google-cloud-billing", reason: null, currency,
    reportAt, coveredFrom: start, coveredThrough: end,
    period: {
      grossMinor: minorFromDecimal(gross, digits), creditsMinor: minorFromDecimal(credits, digits),
      netMinor: minorFromDecimal(net, digits), coveredFrom: start, coveredThrough: end,
    },
  };
}

/** Server-only call; the admin route must verify access first. */
export async function getAdminAiBilling(periodDays: AdminUsagePeriod, now: Date = new Date()): Promise<AdminAiBilling> {
  try {
    if (periodDays !== 7 && periodDays !== 30 && periodDays !== 90) return empty("unavailable");
    const env = (getCloudflareEnv() ?? process.env) as unknown as Record<string, unknown>;
    const config = getConfig(env);
    if (!config) return empty("not_configured");
    const start = [jstDay(new Date(now.getTime() - (periodDays - 1) * DAY_MS)), config.exportFrom].sort()[1];
    // Don't present the newest days as complete. Provider corrections can
    // still revise older costs, and this is not an invoice or wallet balance.
    const end = jstDay(new Date(now.getTime() - REPORTING_LAG_DAYS * DAY_MS));
    if (start > end) return empty("no_data");
    const identity = config.auth.kind === "federated"
      ? config.auth.binding
      : config.auth.email;
    const bindingCache = typeof identity === "string" ? cache : (federatedCache.get(identity) ?? new Map());
    if (typeof identity !== "string" && !federatedCache.has(identity)) federatedCache.set(identity, bindingCache);
    const key = [config.table, config.queryProject, config.appProject, config.service, config.location,
      typeof identity === "string" ? identity : "federated", start, end].join("|");
    const stamp = Date.now();
    const hit = bindingCache.get(key);
    if (hit && hit.expiresAt > stamp) return hit.value;
    const value = await queryBilling(config, start, end);
    if (value.available) {
      if (bindingCache.size >= 8) {
        const first = bindingCache.keys().next().value;
        if (first !== undefined) bindingCache.delete(first);
      }
      bindingCache.set(key, { value, expiresAt: stamp + CACHE_MS });
    }
    return value;
  } catch {
    // Never log or return upstream errors, URLs, credentials, or response bodies.
    return empty("unavailable");
  }
}
