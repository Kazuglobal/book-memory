const API_SECTIONS = new Set(["books", "checkout", "interviews", "share", "shelf-packs", "shelves"]);
const WINDOW_SECONDS = 60;

export async function rejectOverloadedApiRequest(
  request: Pick<Request, "url" | "method"> & { headers: Pick<Headers, "get"> },
  env: Pick<CloudflareEnv, "API_READ_LIMITER" | "API_WRITE_LIMITER">
): Promise<Response | null> {
  const raw = new URL(request.url).pathname;
  // Keep router aliases in the same bucket and never key by a caller-supplied ID.
  const decoded = decodeURIComponent(raw).replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  const pathname = new URL(decoded, "https://local.invalid").pathname.toLowerCase().replace(/\/+$/, "");
  const apiPath = pathname === "/api" || pathname.startsWith("/api/") ? pathname : raw.toLowerCase();
  const [, prefix, section] = apiPath.split("/");
  if (prefix !== "api" || raw.replace(/\/+$/, "") === "/api/webhooks/stripe" || request.method === "OPTIONS") {
    return null;
  }

  const scope = API_SECTIONS.has(section) ? section : "other";
  const isRead = request.method === "GET" || request.method === "HEAD";
  const limiter = isRead ? env.API_READ_LIMITER : env.API_WRITE_LIMITER;
  // This runs only as a Cloudflare Worker. Cloudflare supplies the connecting
  // IP; generic forwarded headers are not a source of identity here.
  const clientKey = request.headers.get("CF-Connecting-IP")?.trim() || "unknown";
  try {
    if (!limiter) throw new Error("Missing API rate limiter binding");
    const { success } = await limiter.limit({ key: `${scope}:${clientKey}` });
    if (success) return null;
    return Response.json({ success: false, error: "Too many requests" }, {
      status: 429,
      headers: { "Cache-Control": "no-store", "Retry-After": String(WINDOW_SECONDS) },
    });
  } catch (error) {
    console.error("[api_ingress_limiter_unavailable]", error);
    return Response.json({ success: false, error: "Service unavailable" }, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": String(WINDOW_SECONDS) },
    });
  }
}
