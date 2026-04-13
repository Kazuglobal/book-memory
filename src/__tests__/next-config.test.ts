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

  it("keeps the production build output in .next", async () => {
    const mod = await import("../../next.config.mjs");
    const config = await mod.default(PHASE_PRODUCTION_BUILD, {
      defaultConfig: {},
    });

    expect(config.distDir).toBe(".next");
  });
});
