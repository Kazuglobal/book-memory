import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TURNSTILE_FREE_BOOK_ACTION,
  TURNSTILE_TEST_SECRET,
  TURNSTILE_TEST_SITEKEY,
  getTurnstileSiteKey,
  isTurnstileTestingKey,
  verifyTurnstileToken,
} from "@/lib/turnstile";

describe("Cloudflare Turnstile verification", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("identifies Cloudflare testing keys", () => {
    expect(isTurnstileTestingKey(TURNSTILE_TEST_SITEKEY)).toBe(true);
    expect(isTurnstileTestingKey(TURNSTILE_TEST_SECRET)).toBe(true);
    expect(isTurnstileTestingKey("0x4AAAAAAArealWidgetKey")).toBe(false);
  });

  it("falls back to Cloudflare testing sitekey in local non-hosted dev and returns null in hosted production without keys", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    vi.stubEnv("DEPLOYMENT_PLATFORM", "local");
    vi.stubEnv("DEPLOYMENT_TIER", "");
    expect(getTurnstileSiteKey()).toBe(TURNSTILE_TEST_SITEKEY);

    vi.stubEnv("DEPLOYMENT_PLATFORM", "cloudflare");
    vi.stubEnv("DEPLOYMENT_TIER", "production");
    expect(getTurnstileSiteKey()).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", TURNSTILE_TEST_SITEKEY);
    expect(getTurnstileSiteKey()).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "0x4AAAAAAArealSiteKey");
    expect(getTurnstileSiteKey()).toBe("0x4AAAAAAArealSiteKey");
  });

  it("verifies success, action, and hostname strictly for real secrets", async () => {
    vi.stubEnv("DEPLOYMENT_PLATFORM", "cloudflare");
    vi.stubEnv("DEPLOYMENT_TIER", "production");
    vi.stubEnv("TURNSTILE_SECRET", "0x4AAAAAAArealSecret");
    vi.stubEnv("TURNSTILE_HOSTNAMES", "omoidana.com");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          action: TURNSTILE_FREE_BOOK_ACTION,
          hostname: "omoidana.com",
        }),
        { status: 200 }
      )
    );

    const result = await verifyTurnstileToken({
      token: "valid-token",
      expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      remoteIp: "203.0.113.5",
    });

    expect(result).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const params = new URLSearchParams(String(init?.body));
    expect(params.get("secret")).toBe("0x4AAAAAAArealSecret");
    expect(params.get("response")).toBe("valid-token");
    expect(params.get("remoteip")).toBe("203.0.113.5");
  });

  it("rejects action mismatch and hostname mismatch", async () => {
    vi.stubEnv("DEPLOYMENT_PLATFORM", "cloudflare");
    vi.stubEnv("DEPLOYMENT_TIER", "production");
    vi.stubEnv("TURNSTILE_SECRET", "0x4AAAAAAArealSecret");
    vi.stubEnv("TURNSTILE_HOSTNAMES", "omoidana.com");

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            action: "other_action",
            hostname: "omoidana.com",
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            action: TURNSTILE_FREE_BOOK_ACTION,
            hostname: "evil.example.com",
          }),
          { status: 200 }
        )
      );

    expect(
      await verifyTurnstileToken({
        token: "tok-1",
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: false, reason: "rejected" });

    expect(
      await verifyTurnstileToken({
        token: "tok-2",
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: false, reason: "rejected" });
  });

  it("fails closed on empty/oversized token, network failure, non-2xx, or missing hosted config", async () => {
    expect(
      await verifyTurnstileToken({
        token: "",
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: false, reason: "invalid_token" });

    expect(
      await verifyTurnstileToken({
        token: "a".repeat(2049),
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: false, reason: "invalid_token" });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("DEPLOYMENT_PLATFORM", "cloudflare");
    vi.stubEnv("DEPLOYMENT_TIER", "production");
    vi.stubEnv("TURNSTILE_SECRET", "");
    vi.stubEnv("TURNSTILE_HOSTNAMES", "omoidana.com");

    expect(
      await verifyTurnstileToken({
        token: "tok",
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: false, reason: "misconfigured" });

    // Production must reject localhost in TURNSTILE_HOSTNAMES
    vi.stubEnv("TURNSTILE_SECRET", "0x4AAAAAAArealSecret");
    vi.stubEnv("TURNSTILE_HOSTNAMES", "omoidana.com,localhost");
    expect(
      await verifyTurnstileToken({
        token: "tok",
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: false, reason: "misconfigured" });

    // Network failure / non-2xx fail closed
    vi.stubEnv("TURNSTILE_HOSTNAMES", "omoidana.com");
    vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(new Response("upstream error", { status: 502 }));

    expect(
      await verifyTurnstileToken({
        token: "tok",
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: false, reason: "network_error" });

    expect(
      await verifyTurnstileToken({
        token: "tok",
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: false, reason: "network_error" });

    errorSpy.mockRestore();
  });

  it("accepts Cloudflare official dummy response only in non-hosted local development", async () => {
    vi.stubEnv("DEPLOYMENT_PLATFORM", "local");
    vi.stubEnv("DEPLOYMENT_TIER", "");
    vi.stubEnv("TURNSTILE_SECRET", "");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          hostname: "example.com",
          action: "",
        }),
        { status: 200 }
      )
    );

    expect(
      await verifyTurnstileToken({
        token: "XXXX.DUMMY.TOKEN.XXXX",
        expectedAction: TURNSTILE_FREE_BOOK_ACTION,
      })
    ).toEqual({ ok: true });
  });
});
