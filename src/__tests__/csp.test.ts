import { describe, expect, it } from "vitest";
import { buildCsp, resolveCspMode } from "@/lib/csp";

describe("resolveCspMode", () => {
  it("recognizes off, report-only and enforce (case/space-insensitive)", () => {
    expect(resolveCspMode("report-only")).toBe("report-only");
    expect(resolveCspMode("  ENFORCE ")).toBe("enforce");
    expect(resolveCspMode("  Off ")).toBe("off");
  });

  it("defaults to off for anything else outside production", () => {
    expect(resolveCspMode(undefined)).toBe("off");
    expect(resolveCspMode("")).toBe("off");
    expect(resolveCspMode("on")).toBe("off");
    expect(resolveCspMode("true")).toBe("off");
    expect(resolveCspMode(undefined, false)).toBe("off");
  });

  it("defaults to enforce when unset in production-like environments", () => {
    expect(resolveCspMode(undefined, true)).toBe("enforce");
    expect(resolveCspMode("", true)).toBe("enforce");
    expect(resolveCspMode("invalid", true)).toBe("enforce");
  });

  it("lets an explicit value override the production default", () => {
    expect(resolveCspMode("off", true)).toBe("off");
    expect(resolveCspMode("report-only", true)).toBe("report-only");
  });
});

describe("buildCsp", () => {
  it("puts the nonce and strict-dynamic in script-src", () => {
    const csp = buildCsp({ nonce: "abc123", isDev: false });
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
  });

  it("never allows 'unsafe-inline' in script-src (the whole point of M-4)", () => {
    const csp = buildCsp({ nonce: "n", isDev: false });
    const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src"));
    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).not.toContain("unsafe-inline");
  });

  it("includes 'unsafe-eval' only in dev", () => {
    expect(buildCsp({ nonce: "n", isDev: true })).toContain("'unsafe-eval'");
    expect(buildCsp({ nonce: "n", isDev: false })).not.toContain("'unsafe-eval'");
  });

  it("preserves the other hardening directives and allows Cloudflare Turnstile", () => {
    const csp = buildCsp({ nonce: "n", isDev: false });
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain("connect-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self' https://checkout.stripe.com");
  });

  it("appends report-uri when provided, omits it otherwise", () => {
    expect(buildCsp({ nonce: "n", isDev: false, reportUri: "/csp-report" })).toContain(
      "report-uri /csp-report"
    );
    expect(buildCsp({ nonce: "n", isDev: false })).not.toContain("report-uri");
  });
});
