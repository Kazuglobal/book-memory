import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAdminAiBilling } from "../lib/adminAiBilling";

const runtime = vi.hoisted(() => ({ env: null as Record<string, unknown> | null }));
vi.mock("../lib/cloudflare", () => ({ getCloudflareEnv: () => runtime.env }));
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const env = {
  OMO_IDANA_BILLING_PROJECT_EXCLUSIVE: "true",
  OMO_IDANA_BILLING_EXPORT_TABLE: "billing-export-prod.usage.gcp_billing_export_v1_012345_ABCDEF_012345",
  OMO_IDANA_BILLING_QUERY_PROJECT: "billing-query-prod",
  OMO_IDANA_GEMINI_PROJECT: "fictional-app-prod",
  OMO_IDANA_GEMINI_BILLING_SERVICE_ID: "0123-4567-890A",
  OMO_IDANA_BILLING_LOCATION: "asia-northeast1",
  OMO_IDANA_BILLING_COVERAGE_START: "2026-12-12",
  OMO_IDANA_BILLING_READER_JSON: JSON.stringify({
    type: "service_account",
    client_email: "synthetic@billing-query-prod.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  }),
};
const token = () => Response.json({ access_token: "synthetic-token" });
const amounts = (currency = "JPY") => Response.json({
  jobComplete: true,
  totalRows: "1",
  rows: [{ f: [currency, "130.7", "-30.2", "100.5", "2026-12-15T06:02:11Z"].map((v) => ({ v })) }],
});
const now = new Date("2026-12-16T14:00:00Z");
const fetchMock = vi.fn();

beforeEach(() => {
  runtime.env = null;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("actual Gemini costs via billing export", () => {
  it("won't make requests if scope or credentials are unset", async () => {
    vi.stubEnv("OMO_IDANA_BILLING_READER_JSON", undefined);
    await expect(getAdminAiBilling(7, now)).resolves.toMatchObject({
      available: false, reason: "not_configured", period: null,
    });
    vi.stubEnv("OMO_IDANA_BILLING_READER_JSON", env.OMO_IDANA_BILLING_READER_JSON);
    vi.stubEnv("OMO_IDANA_BILLING_PROJECT_EXCLUSIVE", undefined);
    await expect(getAdminAiBilling(7, now)).resolves.toMatchObject({ available: false, reason: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requests only exported rows matching explicit service and project and reports source currency", async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(amounts());
    const data = await getAdminAiBilling(7, now);
    expect(data).toEqual({
      available: true, source: "google-cloud-billing", reason: null, currency: "JPY",
      reportAt: "2026-12-15T06:02:11Z", coveredFrom: "2026-12-12", coveredThrough: "2026-12-13",
      period: {
        grossMinor: 131, creditsMinor: -30, netMinor: 101, coveredFrom: "2026-12-12", coveredThrough: "2026-12-13",
      },
    });
    expect(fetchMock.mock.calls[0][0]).toBe("https://oauth2.googleapis.com/token");
    expect(fetchMock.mock.calls[1][0]).toBe("https://bigquery.googleapis.com/bigquery/v2/projects/billing-query-prod/queries");
    const jwt = (fetchMock.mock.calls[0][1].body as URLSearchParams).get("assertion")!;
    expect(JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString())).toMatchObject({
      aud: "https://oauth2.googleapis.com/token",
      iss: "synthetic@billing-query-prod.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/bigquery",
    });
    const job = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(job.query).toContain("WHERE project.id = @appProject AND service.id = @service");
    expect(job.query).toContain("UNNEST(credits)");
    expect(job.query).not.toContain(env.OMO_IDANA_GEMINI_PROJECT);
    expect(job).toMatchObject({ maximumBytesBilled: "1073741824", useLegacySql: false, useQueryCache: true });
    expect(job.queryParameters.map((p: { parameterValue: { value: string } }) => p.parameterValue.value)).toEqual([
      env.OMO_IDANA_GEMINI_PROJECT, env.OMO_IDANA_GEMINI_BILLING_SERVICE_ID, "2026-12-12", "2026-12-13",
    ]);
  });

  it("does not convert absent rows into zero spend", async () => {
    vi.stubEnv("OMO_IDANA_GEMINI_PROJECT", "other-example-prod");
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(Response.json({ jobComplete: true, totalRows: "0" }));
    const data = await getAdminAiBilling(30, now);
    expect(data).toMatchObject({ available: false, reason: "no_data", currency: null, period: null });
  });

  it("keeps provider permission errors and credentials out of the result", async () => {
    vi.stubEnv("OMO_IDANA_GEMINI_PROJECT", "denied-example-prod");
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(Response.json({
      error: "internal project access detail",
    }, { status: 403 }));
    const data = await getAdminAiBilling(90, now);
    expect(data).toMatchObject({ available: false, reason: "unavailable", period: null });
    expect(JSON.stringify(data)).not.toMatch(/project access detail|synthetic/);
  });

  it("can read the result of the same job when BigQuery replies before completing", async () => {
    vi.stubEnv("OMO_IDANA_GEMINI_PROJECT", "async-example-prod");
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(Response.json({
      jobComplete: false,
      jobReference: { projectId: "billing-query-prod", location: "asia-northeast1", jobId: "synthetic_job" },
    })).mockResolvedValueOnce(amounts("USD"));
    const data = await getAdminAiBilling(90, now);
    expect(data).toMatchObject({ available: true, currency: "USD", period: { grossMinor: 13070, creditsMinor: -3020, netMinor: 10050 } });
    expect(fetchMock.mock.calls[2][0]).toContain("/queries/synthetic_job?location=asia-northeast1");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("keyless BigQuery access via Cloudflare", () => {
  function useFederation(binding: unknown = undefined, legacyKey?: string) {
    runtime.env = {
      ...env,
      OMO_IDANA_BILLING_AUTH: "federated",
      OMO_IDANA_BILLING_READER_JSON: legacyKey,
      OMOIDANA_BILLING_GCP: binding,
    };
  }

  it("uses a keyless runtime binding, never global fetch or an Authorization header", async () => {
    const request = vi.fn().mockResolvedValueOnce(amounts());
    const binding = { fetch: request };
    useFederation(binding);
    await expect(getAdminAiBilling(7, now)).resolves.toMatchObject({
      available: true, currency: "JPY", period: { netMinor: 101 },
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.contexts[0]).toBe(binding);
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://bigquery.googleapis.com/bigquery/v2/projects/billing-query-prod/queries");
    expect(init.headers.has("Authorization")).toBe(false);
    expect(init.redirect).toBe("error");
    expect(JSON.parse(init.body)).toMatchObject({ useLegacySql: false, maximumBytesBilled: "1073741824" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the same binding to read a completed job, but rejects another project's job", async () => {
    const ref = { projectId: "billing-query-prod", location: "asia-northeast1", jobId: "test_job" };
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ jobComplete: false, jobReference: ref }))
      .mockResolvedValueOnce(amounts());
    useFederation({ fetch: request });
    await expect(getAdminAiBilling(7, now)).resolves.toMatchObject({ available: true });
    expect(request.mock.calls[1][0]).toContain("/queries/test_job?location=asia-northeast1");
    expect(request.mock.calls[1][1].headers.has("Authorization")).toBe(false);

    const foreign = vi.fn().mockResolvedValueOnce(Response.json({
      jobComplete: false, jobReference: { ...ref, projectId: "unrelated-example" },
    }));
    useFederation({ fetch: foreign });
    await expect(getAdminAiBilling(7, now)).resolves.toMatchObject({ available: false, reason: "unavailable" });
    expect(foreign).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never falls back to JSON credentials for missing or denied federation", async () => {
    useFederation(undefined, env.OMO_IDANA_BILLING_READER_JSON);
    await expect(getAdminAiBilling(7, now)).resolves.toMatchObject({ available: false, reason: "not_configured" });
    const request = vi.fn().mockResolvedValueOnce(Response.json({ message: "private detail" }, { status: 403 }));
    useFederation({ fetch: request }, env.OMO_IDANA_BILLING_READER_JSON);
    const denied = await getAdminAiBilling(7, now);
    expect(denied).toMatchObject({ available: false, reason: "unavailable" });
    expect(JSON.stringify(denied)).not.toContain("private detail");
    expect(request).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires exclusive billing scope even with a working federation", async () => {
    const request = vi.fn().mockResolvedValueOnce(amounts());
    useFederation({ fetch: request });
    delete runtime.env!.OMO_IDANA_BILLING_PROJECT_EXCLUSIVE;
    await expect(getAdminAiBilling(7, now)).resolves.toMatchObject({ available: false, reason: "not_configured" });
    expect(request).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
