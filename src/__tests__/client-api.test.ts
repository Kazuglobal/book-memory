import { describe, expect, it } from "vitest";
import { readApiResponse } from "@/lib/clientApi";

// UX-06: an HTML error page (a 5xx from the platform, a proxy, or a crashed
// route) made res.json() throw, and every screen reported a "network error".
describe("readApiResponse", () => {
  it("returns the JSON envelope the API answered with", async () => {
    const response = new Response(JSON.stringify({ success: true, data: { id: 1 } }), {
      headers: { "content-type": "application/json" },
    });
    await expect(readApiResponse(response)).resolves.toEqual({ success: true, data: { id: 1 } });
  });

  it("keeps the server's error message from a JSON failure", async () => {
    const response = new Response(JSON.stringify({ success: false, error: "期限切れです" }), {
      status: 410,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
    await expect(readApiResponse(response)).resolves.toEqual({
      success: false,
      error: "期限切れです",
    });
  });

  it("turns an HTML error page into an unsuccessful answer instead of throwing", async () => {
    const response = new Response("<html><body>502 Bad Gateway</body></html>", {
      status: 502,
      headers: { "content-type": "text/html" },
    });
    await expect(readApiResponse(response)).resolves.toEqual({ success: false });
  });

  it("does not throw on a body that claims JSON but is broken", async () => {
    const response = new Response("{not json", {
      status: 500,
      headers: { "content-type": "application/json" },
    });
    await expect(readApiResponse(response)).resolves.toEqual({ success: false });
  });

  it("keeps a bare error message from JSON without the envelope", async () => {
    const response = new Response(JSON.stringify({ error: "Too many requests" }), {
      status: 429,
      headers: { "content-type": "application/json" },
    });
    await expect(readApiResponse(response)).resolves.toEqual({
      success: false,
      error: "Too many requests",
    });
  });

  it("reads a test double that only implements json()", async () => {
    const response = { json: async () => ({ success: true, data: "ok" }) } as unknown as Response;
    await expect(readApiResponse(response)).resolves.toEqual({ success: true, data: "ok" });
  });
});
