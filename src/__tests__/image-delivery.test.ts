import { describe, expect, it } from "vitest";
import { wantsSameOriginStream } from "@/lib/imageDelivery";

const BASE = "https://ehon.example.com";

function imageRequest(
  path: string,
  headers: Record<string, string> = {}
): Request {
  return new Request(`${BASE}${path}`, { headers });
}

describe("wantsSameOriginStream", () => {
  it("keeps the signed-URL redirect for ordinary <img> loads", () => {
    expect(
      wantsSameOriginStream(
        imageRequest("/api/books/book_1/cover", { "sec-fetch-site": "same-origin" })
      )
    ).toBe(false);
  });

  it("streams bytes for our own WebGL texture loads", () => {
    expect(
      wantsSameOriginStream(
        imageRequest("/api/books/book_1/cover?stream=1", {
          "sec-fetch-site": "same-origin",
        })
      )
    ).toBe(true);
  });

  it("accepts a same-origin Origin header for browsers without Sec-Fetch-Site", () => {
    expect(
      wantsSameOriginStream(
        imageRequest("/api/books/book_1/cover?stream=1", { origin: BASE })
      )
    ).toBe(true);
  });

  it("ignores ?stream=1 from another site so the redirect cannot be turned off remotely", () => {
    expect(
      wantsSameOriginStream(
        imageRequest("/api/books/book_1/cover?stream=1", {
          "sec-fetch-site": "cross-site",
          origin: "https://attacker.example",
        })
      )
    ).toBe(false);
  });

  it("ignores ?stream=1 from a plain script with no browser headers", () => {
    expect(
      wantsSameOriginStream(imageRequest("/api/books/book_1/cover?stream=1"))
    ).toBe(false);
  });

  it("ignores a malformed Origin header instead of throwing", () => {
    expect(
      wantsSameOriginStream(
        imageRequest("/api/books/book_1/cover?stream=1", { origin: "not a url" })
      )
    ).toBe(false);
  });
});
