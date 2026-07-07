import { afterEach, describe, expect, it, vi } from "vitest";

// 監査Q-1: 全所有権チェックの土台である ownershipSigning の
// characterization テスト。署名の決定性・改ざん検知・本番での
// dev秘密鍵フォールバック遮断が回帰したら検知する。

const ENV_VAR = "TEST_OWNER_SECRET";

async function importModule() {
  return import("@/lib/ownershipSigning");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("signOwnershipToken", () => {
  it("is deterministic for the same secret, resource, and salt", async () => {
    vi.stubEnv(ENV_VAR, "unit-test-secret-value-0123456789abcdef");
    const { signOwnershipToken } = await importModule();

    const a = signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_1", "salt_1");
    const b = signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_1", "salt_1");

    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/); // HMAC-SHA256 hex
  });

  it("changes when the resource id or salt changes", async () => {
    vi.stubEnv(ENV_VAR, "unit-test-secret-value-0123456789abcdef");
    const { signOwnershipToken } = await importModule();

    const base = signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_1", "salt_1");

    expect(signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_2", "salt_1")).not.toBe(base);
    expect(signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_1", "salt_2")).not.toBe(base);
  });

  it("uses fallback env vars when the primary is unset", async () => {
    vi.stubEnv("TEST_OWNER_SECRET_FALLBACK", "fallback-secret-0123456789abcdef");
    const { signOwnershipToken } = await importModule();

    const token = signOwnershipToken(
      { primaryEnvVar: ENV_VAR, fallbackEnvVars: ["TEST_OWNER_SECRET_FALLBACK"] },
      "book_1",
      "salt_1"
    );

    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it("falls back to the predictable dev secret only in local dev/test", async () => {
    // NODE_ENV は vitest 実行時 "test" — フォールバックが許可される環境
    const { signOwnershipToken } = await importModule();

    const token = signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_1", "salt_1");

    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it("throws in a production-like environment when the secret is missing", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const { signOwnershipToken } = await importModule();

    expect(() =>
      signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_1", "salt_1")
    ).toThrow(`Missing required environment variable: ${ENV_VAR}`);
  });
});

describe("matchesOwnershipToken", () => {
  it("accepts the exact expected token", async () => {
    vi.stubEnv(ENV_VAR, "unit-test-secret-value-0123456789abcdef");
    const { signOwnershipToken, matchesOwnershipToken } = await importModule();

    const token = signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_1", "salt_1");

    expect(matchesOwnershipToken(token, token)).toBe(true);
  });

  it("rejects a tampered token of the same length", async () => {
    vi.stubEnv(ENV_VAR, "unit-test-secret-value-0123456789abcdef");
    const { signOwnershipToken, matchesOwnershipToken } = await importModule();

    const token = signOwnershipToken({ primaryEnvVar: ENV_VAR }, "book_1", "salt_1");
    const tampered =
      token.slice(0, -1) + (token.endsWith("0") ? "1" : "0");

    expect(matchesOwnershipToken(token, tampered)).toBe(false);
  });

  it("rejects length mismatches without throwing (timingSafeEqual precondition)", async () => {
    const { matchesOwnershipToken } = await importModule();

    expect(matchesOwnershipToken("a".repeat(64), "a".repeat(63))).toBe(false);
    expect(matchesOwnershipToken("a".repeat(64), "")).toBe(false);
  });

  it("rejects null tokens", async () => {
    const { matchesOwnershipToken } = await importModule();

    expect(matchesOwnershipToken("a".repeat(64), null)).toBe(false);
  });
});
