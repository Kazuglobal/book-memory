/**
 * The `{ success, data, error }` envelope the JSON API routes answer with.
 * `any` keeps call sites as loosely typed as the res.json() they replace.
 */
export interface ApiEnvelope<T = any> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Reads an API answer without assuming it is JSON (UX-06).
 *
 * An HTML error page — a 5xx from the platform or a proxy, or a crashed
 * route — used to make `res.json()` throw, so every screen reported a
 * "network error" and told people to check a connection that was fine. Such
 * an answer now comes back as an unsuccessful envelope without `error`, and
 * the caller shows its own specific failure message ("…できませんでした").
 * A real network failure still rejects `fetch` itself and reaches the
 * caller's catch block.
 */
export async function readApiResponse<T = any>(response: Response): Promise<ApiEnvelope<T>> {
  const contentType =
    typeof response.headers?.get === "function"
      ? (response.headers.get("content-type") ?? "")
      : "";
  if (contentType && !contentType.includes("json")) {
    return { success: false };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { success: false };
  }

  if (typeof body !== "object" || body === null) {
    return { success: false };
  }
  if ("success" in body) {
    return body as ApiEnvelope<T>;
  }
  const { error } = body as { error?: unknown };
  return typeof error === "string" ? { success: false, error } : { success: false };
}
