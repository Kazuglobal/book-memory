import { describe, expect, it } from "vitest";
import { serveFilm } from "../lib/serveFilm.mjs";

function read(range?: string, validator?: string, method = "GET") {
  const headers = new Headers();
  if (range) headers.set("Range", range);
  if (validator) headers.set("If-Range", validator);
  return serveFilm(new Request("https://example.org/lp/film/omoidana.mp4", { method, headers }), {
    fetch: async () => new Response(method === "HEAD" ? null : "0123456789", {
      headers: { "Content-Length": "10", "Content-Type": "video/mp4", ETag: '"v1"' },
    }),
  });
}

describe("film playback when the asset store ignores Range", () => {
  it.each([
    ["0-", "0-9", "0123456789"],
    ["2-5", "2-5", "2345"],
    ["7-99", "7-9", "789"],
    ["-3", "7-9", "789"],
  ])("returns bytes=%s with the matching length", async (range, span, body) => {
    const response = await read("bytes=" + range, '"v1"');
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes " + span + "/10");
    expect(response.headers.get("Content-Length")).toBe(String(body.length));
    expect(await response.text()).toBe(body);
  });

  it("rejects ranges outside the file", async () => {
    const response = await read("bytes=10-");
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */10");
  });

  it("measures the film when the asset binding omits the file size", async () => {
    const response = await serveFilm(new Request("https://example.org/lp/film/omoidana.mp4", {
      headers: { Range: "bytes=6-" },
    }), { fetch: async () => new Response("0123456789") });
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 6-9/10");
    expect(await response.text()).toBe("6789");
  });

  it("returns the entire current file for an outdated validator", async () => {
    const response = await read("bytes=3-", '"v0"');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("0123456789");
  });

  it("advertises support on HEAD without returning a body", async () => {
    const response = await read(undefined, undefined, "HEAD");
    expect(response.headers.get("Accept-Ranges")).toBe("bytes");
    expect(response.body).toBeNull();
  });
});
