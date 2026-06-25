import { afterEach, describe, expect, it, vi } from "vitest";

describe("apiSecurity", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("allows same-origin mutating requests", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://app.example.com");
    const { assertSameOriginRequest } = await import("@/lib/apiSecurity");

    const result = assertSameOriginRequest(
      new Request("https://app.example.com/api/interviews", {
        method: "POST",
        headers: { origin: "https://app.example.com" },
      })
    );

    expect(result).toEqual({ ok: true });
  });

  it("blocks cross-origin mutating requests", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://app.example.com");
    const { assertSameOriginRequest } = await import("@/lib/apiSecurity");

    const result = assertSameOriginRequest(
      new Request("https://app.example.com/api/interviews", {
        method: "POST",
        headers: { origin: "https://evil.example" },
      })
    );

    expect(result).toEqual({ ok: false, status: 403 });
  });

  it("allows same-origin requests using referer fallback", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://app.example.com");
    const { assertSameOriginRequest } = await import("@/lib/apiSecurity");

    const result = assertSameOriginRequest(
      new Request("https://app.example.com/api/interviews", {
        method: "POST",
        headers: { referer: "https://app.example.com/interview/new" },
      })
    );

    expect(result).toEqual({ ok: true });
  });

  it("allows localhost and 127.0.0.1 aliases in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://127.0.0.1:3000");
    const { assertSameOriginRequest } = await import("@/lib/apiSecurity");

    const originResult = assertSameOriginRequest(
      new Request("http://localhost:3000/api/shelves", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      })
    );
    const refererResult = assertSameOriginRequest(
      new Request("http://localhost:3000/api/shelves", {
        method: "POST",
        headers: { referer: "http://localhost:3000/shelf/new" },
      })
    );

    expect(originResult).toEqual({ ok: true });
    expect(refererResult).toEqual({ ok: true });
  });

  it("allows the current loopback dev port when NEXT_PUBLIC_BASE_URL points at another loopback port", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://127.0.0.1:3000");
    const { assertSameOriginRequest } = await import("@/lib/apiSecurity");

    const originResult = assertSameOriginRequest(
      new Request("http://127.0.0.1:3103/api/shelves", {
        method: "POST",
        headers: { origin: "http://127.0.0.1:3103" },
      })
    );
    const refererResult = assertSameOriginRequest(
      new Request("http://127.0.0.1:3103/api/shelves", {
        method: "POST",
        headers: { referer: "http://localhost:3103/shelf/new" },
      })
    );

    expect(originResult).toEqual({ ok: true });
    expect(refererResult).toEqual({ ok: true });
  });

  it("does not allow localhost aliases in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://127.0.0.1:3000");
    const { assertSameOriginRequest } = await import("@/lib/apiSecurity");

    const result = assertSameOriginRequest(
      new Request("http://localhost:3000/api/shelves", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      })
    );

    expect(result).toEqual({ ok: false, status: 403 });
  });

  it("blocks requests with neither origin nor referer", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://app.example.com");
    const { assertSameOriginRequest } = await import("@/lib/apiSecurity");

    const result = assertSameOriginRequest(
      new Request("https://app.example.com/api/interviews", {
        method: "POST",
      })
    );

    expect(result).toEqual({ ok: false, status: 403 });
  });
});
