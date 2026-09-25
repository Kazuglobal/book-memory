import { afterEach, describe, expect, it, vi } from "vitest";
import { getForcedImageFailurePages } from "@/lib/faultInjection";

describe("staging fault injection", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is off by default", () => {
    expect(getForcedImageFailurePages().size).toBe(0);
  });

  it("parses page indices on staging", () => {
    vi.stubEnv("DEPLOYMENT_TIER", "staging");
    vi.stubEnv("STAGING_FORCE_IMAGE_FAILURE_PAGES", "1, 3,x,-2,2.5");

    expect([...getForcedImageFailurePages()].sort()).toEqual([1, 3]);
  });

  it("is inert on production and when the tier is unset, even if the variable is set", () => {
    vi.stubEnv("STAGING_FORCE_IMAGE_FAILURE_PAGES", "0,1");

    vi.stubEnv("DEPLOYMENT_TIER", "production");
    expect(getForcedImageFailurePages().size).toBe(0);

    vi.stubEnv("DEPLOYMENT_TIER", "");
    expect(getForcedImageFailurePages().size).toBe(0);
  });
});
