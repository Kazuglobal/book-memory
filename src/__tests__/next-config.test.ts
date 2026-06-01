import { describe, expect, it } from "vitest";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";

describe("next config", () => {
  it("uses an isolated dist dir for the development server", async () => {
    const mod = await import("../../next.config.mjs");
    const config = await mod.default(PHASE_DEVELOPMENT_SERVER, {
      defaultConfig: {},
    });

    expect(config.distDir).toBe(".next-dev");
  });

  it("uses Next's default production build output", async () => {
    const mod = await import("../../next.config.mjs");
    const config = await mod.default(PHASE_PRODUCTION_BUILD, {
      defaultConfig: {},
    });

    expect(config.distDir).toBeUndefined();
    expect(config.turbopack?.root).toBe(process.cwd());
  });

  it("sets baseline browser security headers on every route", async () => {
    const mod = await import("../../next.config.mjs");
    const config = await mod.default(PHASE_PRODUCTION_BUILD, {
      defaultConfig: {},
    });

    expect(config.headers).toBeTypeOf("function");
    const headers = await config.headers!();

    expect(headers).toEqual([
      expect.objectContaining({
        source: "/:path*",
        headers: expect.arrayContaining([
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: expect.stringContaining("frame-ancestors 'none'"),
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ]),
      }),
    ]);
  });
});
