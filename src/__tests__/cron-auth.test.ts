import { afterEach, describe, expect, it, vi } from "vitest";
import { isCronAuthorized } from "@/lib/cronAuth";

const ORIGINAL_ENV = { ...process.env };

function req(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/cron/x", { headers });
}

describe("isCronAuthorized", () => {
  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.restoreAllMocks();
  });

  it("accepts the exact Bearer CRON_SECRET", () => {
    process.env.CRON_SECRET = "s3cret";
    expect(isCronAuthorized(req({ authorization: "Bearer s3cret" }), "job")).toBe(true);
  });

  it("rejects a missing or wrong token when CRON_SECRET is set", () => {
    process.env.CRON_SECRET = "s3cret";
    expect(isCronAuthorized(req(), "job")).toBe(false);
    expect(isCronAuthorized(req({ authorization: "Bearer nope" }), "job")).toBe(false);
  });

  it("fails closed in production when CRON_SECRET is unset", () => {
    delete process.env.CRON_SECRET;
    process.env.VERCEL_ENV = "production";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(isCronAuthorized(req(), "job")).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][cron_misconfigured]")
    );
  });

  it("allows unauthenticated calls in dev when CRON_SECRET is unset", () => {
    delete process.env.CRON_SECRET;
    delete process.env.VERCEL_ENV;
    const original = process.env.NODE_ENV;
    Object.defineProperty(process.env, "NODE_ENV", { value: "development", configurable: true });

    expect(isCronAuthorized(req(), "job")).toBe(true);

    Object.defineProperty(process.env, "NODE_ENV", { value: original, configurable: true });
  });
});
