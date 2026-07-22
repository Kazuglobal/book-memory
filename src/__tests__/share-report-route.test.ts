import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findPublicShareBook: vi.fn(),
  checkShareLikeRateLimit: vi.fn(),
}));

vi.mock("@/lib/bookEngagement", () => ({
  findPublicShareBook: mocks.findPublicShareBook,
}));

vi.mock("@/lib/rateLimit", () => ({
  checkShareLikeRateLimit: mocks.checkShareLikeRateLimit,
  getClientKey: () => "test-key",
}));

const VALID_UUID = "660e8400-e29b-41d4-a716-446655440000";

function reportRequest(body: unknown = {}) {
  return new Request(`http://localhost/api/share/${VALID_UUID}/report`, {
    method: "POST",
    headers: { origin: "http://localhost", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/share/[uuid]/report", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("records an [ALERT] and thanks the reporter for a live public share", async () => {
    mocks.checkShareLikeRateLimit.mockResolvedValue({ allowed: true });
    mocks.findPublicShareBook.mockResolvedValue({ ok: true, bookId: "book_1" });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const { POST } = await import("@/app/api/share/[uuid]/report/route");
    const response = await POST(reportRequest({ reason: "不適切な表現" }), {
      params: Promise.resolve({ uuid: VALID_UUID }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][content_report]")
    );
    warnSpy.mockRestore();
  });

  it("returns 404 for an invalid uuid before touching the rate limiter", async () => {
    const { POST } = await import("@/app/api/share/[uuid]/report/route");
    const response = await POST(
      new Request("http://localhost/api/share/not-a-uuid/report", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: "{}",
      }),
      { params: Promise.resolve({ uuid: "not-a-uuid" }) }
    );

    expect(response.status).toBe(404);
    expect(mocks.checkShareLikeRateLimit).not.toHaveBeenCalled();
  });

  it("hides a non-public or expired share", async () => {
    mocks.checkShareLikeRateLimit.mockResolvedValue({ allowed: true });
    mocks.findPublicShareBook.mockResolvedValue({
      ok: false,
      error: "共有リンクが見つかりません",
      status: 404,
    });

    const { POST } = await import("@/app/api/share/[uuid]/report/route");
    const response = await POST(reportRequest(), {
      params: Promise.resolve({ uuid: VALID_UUID }),
    });

    expect(response.status).toBe(404);
  });
});
