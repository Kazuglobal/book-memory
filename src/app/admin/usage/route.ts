import { createHash, timingSafeEqual } from "node:crypto";
import { renderAdminUsage, USAGE_STYLE } from "./view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIN_LENGTH = 32;
const MAX_LENGTH = 160;
const styleHash = createHash("sha256").update(USAGE_STYLE).digest("base64");

function respond(body: string, status: number, options?: { challenge?: boolean; html?: boolean }) {
  const headers = new Headers({
    "Cache-Control": "private, no-store, max-age=0, must-revalidate",
    "CDN-Cache-Control": "no-store",
    "Cloudflare-CDN-Cache-Control": "no-store",
    "Vary": "Authorization",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": `default-src 'none'; style-src 'sha256-${styleHash}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    "Content-Type": options?.html ? "text/html; charset=utf-8" : "text/plain; charset=utf-8",
  });
  if (options?.challenge) headers.set("WWW-Authenticate", 'Basic realm="Omoidana Admin", charset="UTF-8"');
  return new Response(body, { status, headers });
}

function acceptsCredential(header: string | null, password: string): boolean {
  if (!header || header.length > 256) return false;
  const encoded = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(header)?.[1];
  if (!encoded) return false;
  const received = Buffer.from(encoded, "base64");
  if (received.toString("base64") !== encoded) return false;
  const expected = createHash("sha256").update(`admin:${password}`).digest();
  const actual = createHash("sha256").update(received).digest();
  return timingSafeEqual(actual, expected);
}

export async function GET(request: Request): Promise<Response> {
  const password = process.env.OMOIDANA_ADMIN_PASSWORD;
  const url = new URL(request.url);
  const allowedProtocol = url.protocol === "https:" ||
    (process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));

  // Do not challenge for credentials over cleartext or show a partially configured page.
  if (!allowedProtocol || !password || password.length < MIN_LENGTH || password.length > MAX_LENGTH ||
      !/^[!-~]+$/.test(password)) {
    return respond("Not found", 404);
  }
  if (!acceptsCredential(request.headers.get("authorization"), password)) {
    return respond("Administrator access only", 401, { challenge: true });
  }

  const days = url.searchParams.get("days");
  const periodDays = days === "7" ? 7 : days === "90" ? 90 : 30;
  try {
    const { getAdminUsageMetrics } = await import("@/lib/adminUsageMetrics");
    const report = await getAdminUsageMetrics(periodDays);
    const [payments, aiBilling] = await Promise.all([
      import("@/lib/adminPayments").then(({ getAdminPayments }) =>
        getAdminPayments(report.periodStartAt, report.asOf)).catch(() => null),
      import("@/lib/adminAiBilling").then(({ getAdminAiBilling }) =>
        getAdminAiBilling(periodDays, new Date(report.asOf))).catch(() => null),
    ]);
    return respond(renderAdminUsage(report, payments, aiBilling), 200, { html: true });
  } catch {
    // Do not surface query details or return fabricated zeroes on database errors.
    return respond("ただいま集計を読み込めません。時間をおいて再読み込みしてください。", 503);
  }
}
