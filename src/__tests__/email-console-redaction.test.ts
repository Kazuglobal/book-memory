import { afterEach, describe, expect, it, vi } from "vitest";
import { formatConsoleEmail } from "@/lib/email";

const MESSAGE = {
  to: "someone@example.com",
  subject: "Recover your books",
  text: "Open https://example.com/api/recover?token=secret-token to restore access.",
};

describe("console email driver (review 2026-09-02, P-4)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prints the full body in local development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEPLOYMENT_TIER", "");
    expect(formatConsoleEmail(MESSAGE)).toContain("secret-token");
  });

  it("never logs the magic link or full address on hosted staging", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEPLOYMENT_TIER", "staging");
    const line = formatConsoleEmail(MESSAGE);
    expect(line).not.toContain("secret-token");
    expect(line).not.toContain("someone@example.com");
    expect(line).toContain("s***@example.com");
    expect(line).toContain("body redacted");
  });
});
