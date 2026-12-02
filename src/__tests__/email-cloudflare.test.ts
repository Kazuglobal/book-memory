import { afterEach, describe, expect, it, vi } from "vitest";

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");

describe("Cloudflare Email Service driver", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    delete (globalThis as Record<PropertyKey, unknown>)[CLOUDFLARE_CONTEXT_SYMBOL];
  });

  it("sends email through the Cloudflare EMAIL binding with a plain EMAIL_FROM address", async () => {
    const send = vi.fn(async () => ({ messageId: "<test@example.com>" }));
    (globalThis as Record<PropertyKey, unknown>)[CLOUDFLARE_CONTEXT_SYMBOL] = {
      env: {
        DEPLOYMENT_PLATFORM: "cloudflare",
        EMAIL: { send },
      },
    };
    vi.stubEnv("EMAIL_DRIVER", "cloudflare");
    vi.stubEnv("EMAIL_FROM", "noreply@example.com");

    const { sendEmail } = await import("@/lib/email");
    await sendEmail({
      to: "reader@example.com",
      subject: "Test via Cloudflare binding",
      text: "Hello from omoidana!",
      html: "<p>Hello from omoidana!</p>",
    });

    expect(send).toHaveBeenCalledWith({
      from: "noreply@example.com",
      to: "reader@example.com",
      subject: "Test via Cloudflare binding",
      text: "Hello from omoidana!",
      html: "<p>Hello from omoidana!</p>",
    });
  });

  it("converts display-name EMAIL_FROM into Cloudflare EmailAddress object", async () => {
    const send = vi.fn(async () => ({ messageId: "<named@example.com>" }));
    (globalThis as Record<PropertyKey, unknown>)[CLOUDFLARE_CONTEXT_SYMBOL] = {
      env: {
        DEPLOYMENT_PLATFORM: "cloudflare",
        EMAIL: { send },
      },
    };
    vi.stubEnv("EMAIL_DRIVER", "cloudflare");
    vi.stubEnv("EMAIL_FROM", "おもいだな <noreply@example.com>");

    const { sendEmail } = await import("@/lib/email");
    await sendEmail({
      to: "reader@example.com",
      subject: "Named sender",
      text: "Body text",
      replyTo: "Support <support@example.com>",
    });

    expect(send).toHaveBeenCalledWith({
      from: { email: "noreply@example.com", name: "おもいだな" },
      to: "reader@example.com",
      replyTo: { email: "support@example.com", name: "Support" },
      subject: "Named sender",
      text: "Body text",
    });
  });

  it("rejects CR/LF, NUL, and multi-address spoofing in EMAIL_FROM or recipient", async () => {
    const send = vi.fn(async () => ({ messageId: "<blocked@example.com>" }));
    (globalThis as Record<PropertyKey, unknown>)[CLOUDFLARE_CONTEXT_SYMBOL] = {
      env: {
        DEPLOYMENT_PLATFORM: "cloudflare",
        EMAIL: { send },
      },
    };
    vi.stubEnv("EMAIL_DRIVER", "cloudflare");

    const { sendEmail, isEmailConfigured } = await import("@/lib/email");
    for (const badFrom of [
      "noreply@example.com\r\nBcc: attacker@example.com",
      "noreply\x00@example.com",
      "Alice <attacker@evil.com>, Bob <noreply@example.com>",
      "a@b.com,evil@b.com",
    ]) {
      vi.stubEnv("EMAIL_FROM", badFrom);
      expect(isEmailConfigured(), badFrom).toBe(false);
      await expect(
        sendEmail({
          to: "reader@example.com",
          subject: "Test",
          text: "Body",
        }),
        badFrom
      ).rejects.toThrow("Invalid email address");
    }
    expect(send).not.toHaveBeenCalled();
  });

  it("falls back to Cloudflare env vars when process.env values are empty strings", async () => {
    const send = vi.fn(async () => ({ messageId: "<fallback@example.com>" }));
    (globalThis as Record<PropertyKey, unknown>)[CLOUDFLARE_CONTEXT_SYMBOL] = {
      env: {
        DEPLOYMENT_PLATFORM: "cloudflare",
        EMAIL_DRIVER: "cloudflare",
        EMAIL_FROM: "おもいだな <noreply@example.com>",
        EMAIL: { send },
      },
    };
    vi.stubEnv("EMAIL_DRIVER", "   ");
    vi.stubEnv("EMAIL_FROM", "");

    const { sendEmail, isEmailConfigured } = await import("@/lib/email");
    expect(isEmailConfigured()).toBe(true);
    await sendEmail({
      to: "reader@example.com",
      subject: "Fallback test",
      text: "Body",
    });

    expect(send).toHaveBeenCalledWith({
      from: { email: "noreply@example.com", name: "おもいだな" },
      to: "reader@example.com",
      subject: "Fallback test",
      text: "Body",
    });
  });

  it("throws a clear error when EMAIL binding is missing", async () => {
    vi.stubEnv("EMAIL_DRIVER", "cloudflare");
    vi.stubEnv("EMAIL_FROM", "noreply@example.com");

    const { sendEmail } = await import("@/lib/email");
    await expect(
      sendEmail({
        to: "reader@example.com",
        subject: "Test",
        text: "Body",
      })
    ).rejects.toThrow("EMAIL_DRIVER=cloudflare requires the Cloudflare send_email binding EMAIL");
  });

  it("throws a clear error when EMAIL_FROM is missing", async () => {
    const send = vi.fn(async () => ({ messageId: "<missing-from@example.com>" }));
    (globalThis as Record<PropertyKey, unknown>)[CLOUDFLARE_CONTEXT_SYMBOL] = {
      env: {
        DEPLOYMENT_PLATFORM: "cloudflare",
        EMAIL: { send },
      },
    };
    vi.stubEnv("EMAIL_DRIVER", "cloudflare");
    vi.stubEnv("EMAIL_FROM", "");

    const { sendEmail } = await import("@/lib/email");
    await expect(
      sendEmail({
        to: "reader@example.com",
        subject: "Test",
        text: "Body",
      })
    ).rejects.toThrow("EMAIL_DRIVER=cloudflare requires EMAIL_FROM");
  });
});
