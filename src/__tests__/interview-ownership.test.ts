import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookiesGet: vi.fn(),
  interviewFindUnique: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: () => ({
    get: mocks.cookiesGet,
  }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: {
      findUnique: mocks.interviewFindUnique,
    },
  },
}));

describe("interview ownership", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("accepts a matching owner cookie", async () => {
    const { assertCanEditInterview, createInterviewOwnerCookie } = await import(
      "@/lib/interviewOwnership"
    );
    const cookie = createInterviewOwnerCookie("interview_1", "salt_123");
    const request = new Request("http://localhost", {
      headers: {
        cookie: `${cookie.name}=${cookie.value}`,
      },
    });

    await expect(
      assertCanEditInterview(request, "interview_1", "salt_123")
    ).resolves.toBe(true);
  });

  it("rejects a missing owner cookie", async () => {
    const { assertCanEditInterview } = await import("@/lib/interviewOwnership");
    const request = new Request("http://localhost");

    await expect(
      assertCanEditInterview(request, "interview_1", "salt_123")
    ).resolves.toBe(false);
  });

  it("rejects an invalid owner cookie", async () => {
    const { assertCanEditInterview, getInterviewOwnerCookieName } = await import(
      "@/lib/interviewOwnership"
    );
    const request = new Request("http://localhost", {
      headers: {
        cookie: `${getInterviewOwnerCookieName("interview_1")}=invalid-token`,
      },
    });

    await expect(
      assertCanEditInterview(request, "interview_1", "salt_123")
    ).resolves.toBe(false);
  });

  it("falls back to BOOK_OWNER_SECRET when INTERVIEW_OWNER_SECRET is unset", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("INTERVIEW_OWNER_SECRET", "");
    vi.stubEnv("BOOK_OWNER_SECRET", "shared-owner-secret");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "stripe-webhook-secret");
    vi.stubEnv("STRIPE_SECRET_KEY", "stripe-secret-key");

    const { assertCanEditInterview, createInterviewOwnerCookie } = await import(
      "@/lib/interviewOwnership"
    );
    const cookie = createInterviewOwnerCookie("interview_1", "salt_123");
    const request = new Request("http://localhost", {
      headers: {
        cookie: `${cookie.name}=${cookie.value}`,
      },
    });

    await expect(
      assertCanEditInterview(request, "interview_1", "salt_123")
    ).resolves.toBe(true);
  });

  it("does not fall back to Stripe secrets for interview ownership signing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("INTERVIEW_OWNER_SECRET", "");
    vi.stubEnv("BOOK_OWNER_SECRET", "");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "stripe-webhook-secret");
    vi.stubEnv("STRIPE_SECRET_KEY", "stripe-secret-key");

    const { createInterviewOwnerCookie } = await import("@/lib/interviewOwnership");

    expect(() => createInterviewOwnerCookie("interview_1", "salt_123")).toThrow(
      "Missing required environment variable: INTERVIEW_OWNER_SECRET"
    );
  });

  it("locks legacy interviews on page gating when ownerTokenSalt is missing", async () => {
    mocks.interviewFindUnique.mockResolvedValue({ ownerTokenSalt: null });

    const { canEditInterviewById } = await import("@/lib/interviewOwnership");

    await expect(canEditInterviewById("interview_legacy")).resolves.toBe(false);
    expect(mocks.cookiesGet).not.toHaveBeenCalled();
  });

  it("locks legacy interviews on API access when ownerTokenSalt is missing", async () => {
    const { ensureInterviewOwnerAccess } = await import("@/lib/interviewOwnership");
    const result = await ensureInterviewOwnerAccess(
      new Request("http://localhost"),
      "interview_legacy",
      null
    );

    expect(result).toEqual({ ok: false });
  });
});
