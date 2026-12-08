import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FREE_BOOK_PAGES,
  FREE_BOOK_PLACEHOLDER_EMAIL,
  FREE_PLAN_KEY,
} from "@/lib/constants";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  paymentCreate: vi.fn(),
  paymentUpdateMany: vi.fn(),
  bookFindFirst: vi.fn(async (): Promise<{ id: string } | null> => null),
  bookFindUnique: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
  verifyTurnstileToken: vi.fn(),
  checkFreeBookRateLimit: vi.fn(),
  checkFreeBookVerificationRateLimit: vi.fn(),
  reserveFreeBookDailyQuota: vi.fn(),
  releaseQuota: vi.fn(),
  findRedeemableShelfPackSeat: vi.fn(
    async (): Promise<{ plan: string; seatsLeft: number } | null> => null
  ),
}));

vi.mock("@/lib/shelfPackEligibility", () => ({
  findRedeemableShelfPackSeat: mocks.findRedeemableShelfPackSeat,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: { findUnique: mocks.interviewFindUnique },
    payment: {
      findFirst: mocks.paymentFindFirst,
      create: mocks.paymentCreate,
      updateMany: mocks.paymentUpdateMany,
    },
    book: {
      findFirst: mocks.bookFindFirst,
      findUnique: mocks.bookFindUnique,
    },
  },
}));

vi.mock("@/lib/processPayment", () => ({
  processPaymentAndGenerateBook: mocks.processPaymentAndGenerateBook,
}));

vi.mock("@/lib/turnstile", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/turnstile")>();
  return {
    ...original,
    verifyTurnstileToken: mocks.verifyTurnstileToken,
  };
});

vi.mock("@/lib/rateLimit", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/rateLimit")>();
  return {
    ...original,
    checkFreeBookRateLimit: mocks.checkFreeBookRateLimit,
    checkFreeBookVerificationRateLimit: mocks.checkFreeBookVerificationRateLimit,
  };
});

vi.mock("@/lib/geminiQuota", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/geminiQuota")>();
  return {
    ...original,
    reserveFreeBookDailyQuota: mocks.reserveFreeBookDailyQuota,
  };
});

const INTERVIEW_ID = "clxinterviewvalidabcde12";
const SALT = "salt-free-book-1234";

async function ownerCookieHeader(): Promise<string> {
  const { createInterviewOwnerCookie } = await import("@/lib/interviewOwnership");
  const cookie = createInterviewOwnerCookie(INTERVIEW_ID, SALT);
  return `${cookie.name}=${cookie.value}`;
}

function completedInterview(userAnswers = 3, overrides: Record<string, unknown> = {}) {
  const turns = [];
  for (let i = 0; i < userAnswers; i += 1) {
    turns.push({ role: "assistant" });
    turns.push({ role: "user" });
  }
  return {
    id: INTERVIEW_ID,
    status: "completed",
    shelfId: "clxshelfvalidabcdefgh12",
    ownerTokenSalt: SALT,
    turns,
    ...overrides,
  };
}

function setupHappyPath() {
  mocks.verifyTurnstileToken.mockResolvedValue({ ok: true });
  mocks.checkFreeBookVerificationRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  mocks.checkFreeBookRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  mocks.reserveFreeBookDailyQuota.mockResolvedValue(mocks.releaseQuota);
  mocks.releaseQuota.mockResolvedValue(undefined);
  mocks.interviewFindUnique.mockResolvedValue(completedInterview(5));
  mocks.paymentFindFirst.mockResolvedValue(null);
  mocks.bookFindFirst.mockResolvedValue(null);
  mocks.paymentCreate.mockResolvedValue({ id: "pay_free_1" });
  mocks.processPaymentAndGenerateBook.mockResolvedValue("clxfreebookabcdefghij12");
  mocks.bookFindUnique.mockResolvedValue({ ownerTokenSalt: "book-salt-1" });
}

describe("POST /api/books/free", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("stops a rate-limited verification before Turnstile, DB lookups or generation", async () => {
    setupHappyPath();
    mocks.checkFreeBookVerificationRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });
    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(new Request("http://localhost/api/books/free", {
      method: "POST",
      body: JSON.stringify({ interviewId: INTERVIEW_ID, illustrationStyle: "watercolor", turnstileToken: "valid-token" }),
    }));

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(mocks.verifyTurnstileToken).not.toHaveBeenCalled();
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
    expect(mocks.reserveFreeBookDailyQuota).not.toHaveBeenCalled();
  });

  it("rejects an oversized body before using the verification budget", async () => {
    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(new Request("http://localhost/api/books/free", {
      method: "POST",
      body: JSON.stringify({ text: "あ".repeat(6000) }),
    }));

    expect(response.status).toBe(413);
    expect(mocks.checkFreeBookVerificationRateLimit).not.toHaveBeenCalled();
    expect(mocks.verifyTurnstileToken).not.toHaveBeenCalled();
  });

  it("creates a free 2-page mini-book after Turnstile, interview, rate-limit, and 300/day quota checks", async () => {
    setupHappyPath();

    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(
      new Request("http://localhost/api/books/free", {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          turnstileToken: "valid-token",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { bookId: "clxfreebookabcdefghij12" },
    });
    expect(mocks.verifyTurnstileToken).toHaveBeenCalledWith({
      token: "valid-token",
      expectedAction: "free_book",
      remoteIp: expect.any(String),
    });
    expect(mocks.checkFreeBookRateLimit).toHaveBeenCalledOnce();
    expect(mocks.reserveFreeBookDailyQuota).toHaveBeenCalledOnce();
    expect(mocks.releaseQuota).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        interviewId: INTERVIEW_ID,
        email: FREE_BOOK_PLACEHOLDER_EMAIL,
        type: "initial",
        illustrationStyle: "watercolor",
        plan: FREE_PLAN_KEY,
        pageCount: FREE_BOOK_PAGES,
        amountYen: 0,
        status: "pending",
        stripeSessionId: expect.stringMatching(/^free_/),
      }),
      select: { id: true },
    });
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay_free_1",
        plan: FREE_PLAN_KEY,
        pageCount: 2,
        type: "initial",
      })
    );
    expect(response.headers.get("set-cookie")).toContain(
      "ehon_owner_clxfreebookabcdefghij12="
    );
  });

  it("rejects failed Turnstile checks with 403 and misconfigured Turnstile with 503", async () => {
    mocks.verifyTurnstileToken
      .mockResolvedValueOnce({ ok: false, reason: "rejected" })
      .mockResolvedValueOnce({ ok: false, reason: "misconfigured" });

    const { POST } = await import("@/app/api/books/free/route");
    const makeReq = async () =>
      POST(
        new Request("http://localhost/api/books/free", {
          method: "POST",
          headers: { cookie: await ownerCookieHeader() },
          body: JSON.stringify({
            interviewId: INTERVIEW_ID,
            illustrationStyle: "watercolor",
            turnstileToken: "bad-token",
          }),
        })
      );

    const rejected = await makeReq();
    expect(rejected.status).toBe(403);

    const misconfigured = await makeReq();
    expect(misconfigured.status).toBe(503);
    expect(mocks.reserveFreeBookDailyQuota).not.toHaveBeenCalled();
  });

  it("requires a completed interview with at least 3 user answers", async () => {
    setupHappyPath();
    mocks.interviewFindUnique.mockResolvedValueOnce(completedInterview(2));

    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(
      new Request("http://localhost/api/books/free", {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          turnstileToken: "valid-token",
        }),
      })
    );

    expect(response.status).toBe(400);
    expect(mocks.reserveFreeBookDailyQuota).not.toHaveBeenCalled();
  });

  it("enforces the 24h IP rate limit with 429 and Retry-After", async () => {
    setupHappyPath();
    mocks.checkFreeBookRateLimit.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 43200,
    });

    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(
      new Request("http://localhost/api/books/free", {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          turnstileToken: "valid-token",
        }),
      })
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("43200");
    expect(mocks.reserveFreeBookDailyQuota).not.toHaveBeenCalled();
  });

  it("enforces 1 free mini-book per interview even after deletion", async () => {
    setupHappyPath();
    mocks.paymentFindFirst.mockImplementation(
      async (args: { where?: { plan?: string } }) =>
        args?.where?.plan === FREE_PLAN_KEY ? { status: "paid" } : null
    );

    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(
      new Request("http://localhost/api/books/free", {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          turnstileToken: "valid-token",
        }),
      })
    );

    expect(response.status).toBe(409);
    expect(mocks.reserveFreeBookDailyQuota).not.toHaveBeenCalled();
  });

  it("returns 503 when the isolated 300/day free book cap is reached", async () => {
    setupHappyPath();
    const { FreeBookQuotaExceededError } = await import("@/lib/geminiQuota");
    mocks.reserveFreeBookDailyQuota.mockRejectedValueOnce(
      new FreeBookQuotaExceededError()
    );

    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(
      new Request("http://localhost/api/books/free", {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          turnstileToken: "valid-token",
        }),
      })
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("releases the daily free quota slot if book generation fails to start", async () => {
    setupHappyPath();
    mocks.processPaymentAndGenerateBook.mockResolvedValueOnce(null);

    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(
      new Request("http://localhost/api/books/free", {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          turnstileToken: "valid-token",
        }),
      })
    );

    expect(response.status).toBe(500);
    expect(mocks.releaseQuota).toHaveBeenCalledOnce();
  });

  // Review 2026-12-02: a free book made while the organizer's prepaid seat was
  // still open hid the seat for good, and the participant paid a second time.
  it("refuses the free mini-book while the shelf still has a prepaid seat", async () => {
    setupHappyPath();
    mocks.findRedeemableShelfPackSeat.mockResolvedValueOnce({ plan: "standard", seatsLeft: 3 });

    const { POST } = await import("@/app/api/books/free/route");
    const response = await POST(
      new Request("http://localhost/api/books/free", {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          turnstileToken: "valid-token",
        }),
      })
    );

    expect(response.status).toBe(409);
    expect(mocks.findRedeemableShelfPackSeat).toHaveBeenCalledWith({
      shelfId: "clxshelfvalidabcdefgh12",
      interviewId: INTERVIEW_ID,
      cookieHeader: expect.stringContaining("ehon_interview_owner_"),
    });
    expect(mocks.checkFreeBookRateLimit).not.toHaveBeenCalled();
    expect(mocks.reserveFreeBookDailyQuota).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });
});

describe("POST /api/books/free: the address sent to Turnstile", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  // The rate-limit key is percent-encoded; siteverify wants the address itself.
  it("sends an IPv6 address unencoded", async () => {
    vi.stubEnv("RATELIMIT_TRUSTED_PROXY", "cloudflare");
    setupHappyPath();

    const { POST } = await import("@/app/api/books/free/route");
    await POST(
      new Request("http://localhost/api/books/free", {
        method: "POST",
        headers: { cookie: await ownerCookieHeader(), "cf-connecting-ip": "2001:db8::1" },
        body: JSON.stringify({
          interviewId: INTERVIEW_ID,
          illustrationStyle: "watercolor",
          turnstileToken: "valid-token",
        }),
      })
    );

    expect(mocks.verifyTurnstileToken).toHaveBeenCalledWith(
      expect.objectContaining({ remoteIp: "2001:db8::1" })
    );
  });
});
