import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  interviewUpdateMany: vi.fn(),
  generateCoverPreview: vi.fn(),
  checkInterviewPreviewRateLimit: vi.fn(),
  saveInterviewPreviewImage: vi.fn(),
  deleteInterviewPreviewImage: vi.fn(),
  readPageImage: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: {
      findUnique: mocks.interviewFindUnique,
      updateMany: mocks.interviewUpdateMany,
    },
  },
}));

vi.mock("@/lib/coverPreview", () => ({
  generateCoverPreview: mocks.generateCoverPreview,
}));

vi.mock("@/lib/storage", () => ({
  bookAssetStorage: {
    saveInterviewPreviewImage: mocks.saveInterviewPreviewImage,
    deleteInterviewPreviewImage: mocks.deleteInterviewPreviewImage,
    readPageImage: mocks.readPageImage,
  },
}));

vi.mock("@/lib/rateLimit", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/rateLimit")>();
  return {
    ...original,
    checkInterviewPreviewRateLimit: mocks.checkInterviewPreviewRateLimit,
  };
});

const INTERVIEW_ID = "clxinterviewvalidabcde12";
const SALT = "salt-1234";

async function ownerCookieHeader(): Promise<string> {
  const { createInterviewOwnerCookie } = await import("@/lib/interviewOwnership");
  const cookie = createInterviewOwnerCookie(INTERVIEW_ID, SALT);
  return `${cookie.name}=${cookie.value}`;
}

function completedInterview(overrides: Record<string, unknown> = {}) {
  return {
    id: INTERVIEW_ID,
    status: "completed",
    ownerTokenSalt: SALT,
    previewGeneratedAt: null,
    previewStyle: null,
    previewStorageKey: null,
    turns: [
      { id: "t1", turnIndex: 0, role: "assistant", content: "最近どう？" },
      { id: "t2", turnIndex: 1, role: "user", content: "福岡でカフェをはじめた" },
    ],
    ...overrides,
  };
}

describe("POST /api/interviews/[interviewId]/preview", () => {
  beforeEach(() => {
    mocks.saveInterviewPreviewImage.mockResolvedValue({
      storageKey: `interviews/${INTERVIEW_ID}/previews/preview.png`,
    });
    mocks.deleteInterviewPreviewImage.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("generates and stores a cover preview once", async () => {
    mocks.checkInterviewPreviewRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.interviewFindUnique.mockResolvedValue(completedInterview());
    mocks.generateCoverPreview.mockResolvedValue({
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });
    mocks.interviewUpdateMany.mockResolvedValue({ count: 1 });

    const { POST } = await import("@/app/api/interviews/[interviewId]/preview/route");
    const response = await POST(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview`, {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ style: "watercolor" }),
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { alreadyGenerated: false, style: "watercolor" },
    });
    expect(mocks.generateCoverPreview).toHaveBeenCalledOnce();
    expect(mocks.interviewUpdateMany).toHaveBeenCalledTimes(2);
    expect(mocks.interviewUpdateMany.mock.calls[0][0]).toEqual({
      where: expect.objectContaining({
        id: INTERVIEW_ID,
        OR: expect.any(Array),
      }),
      data: { previewGeneratedAt: expect.any(Date) },
    });
    expect(mocks.interviewUpdateMany.mock.calls[1][0]).toEqual({
      where: {
        id: INTERVIEW_ID,
        previewGeneratedAt: expect.any(Date),
        previewStorageKey: null,
      },
      data: expect.objectContaining({
        previewStorageKey: `interviews/${INTERVIEW_ID}/previews/preview.png`,
        previewStyle: "watercolor",
      }),
    });
  });

  it("returns alreadyGenerated without calling Gemini when a preview exists", async () => {
    mocks.checkInterviewPreviewRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.interviewFindUnique.mockResolvedValue(
      completedInterview({
        previewGeneratedAt: new Date("2026-07-01T00:00:00.000Z"),
        previewStyle: "storybook",
        previewStorageKey: `interviews/${INTERVIEW_ID}/previews/existing.png`,
      })
    );

    const { POST } = await import("@/app/api/interviews/[interviewId]/preview/route");
    const response = await POST(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview`, {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ style: "watercolor" }),
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data.alreadyGenerated).toBe(true);
    expect(json.data.style).toBe("storybook");
    expect(mocks.generateCoverPreview).not.toHaveBeenCalled();
  });

  it("rejects invalid styles", async () => {
    const { POST } = await import("@/app/api/interviews/[interviewId]/preview/route");
    const response = await POST(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview`, {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ style: "not-a-style" }),
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(400);
    expect(mocks.generateCoverPreview).not.toHaveBeenCalled();
  });

  it("hides interviews from non-owners", async () => {
    mocks.checkInterviewPreviewRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.interviewFindUnique.mockResolvedValue(completedInterview());

    const { POST } = await import("@/app/api/interviews/[interviewId]/preview/route");
    const response = await POST(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview`, {
        method: "POST",
        body: JSON.stringify({ style: "watercolor" }),
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(404);
    expect(mocks.generateCoverPreview).not.toHaveBeenCalled();
  });

  it("requires a completed interview", async () => {
    mocks.checkInterviewPreviewRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.interviewFindUnique.mockResolvedValue(completedInterview({ status: "active" }));

    const { POST } = await import("@/app/api/interviews/[interviewId]/preview/route");
    const response = await POST(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview`, {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ style: "watercolor" }),
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(400);
    expect(mocks.generateCoverPreview).not.toHaveBeenCalled();
  });

  it("returns 429 when rate limited", async () => {
    mocks.checkInterviewPreviewRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });

    const { POST } = await import("@/app/api/interviews/[interviewId]/preview/route");
    const response = await POST(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview`, {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ style: "watercolor" }),
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
  });

  it("returns 502 when generation fails", async () => {
    const warnSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.checkInterviewPreviewRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.interviewFindUnique.mockResolvedValue(completedInterview());
    mocks.generateCoverPreview.mockRejectedValue(new Error("gemini down"));

    const { POST } = await import("@/app/api/interviews/[interviewId]/preview/route");
    const response = await POST(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview`, {
        method: "POST",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ style: "watercolor" }),
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(502);
    expect(mocks.interviewUpdateMany).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
  });
});

describe("GET /api/interviews/[interviewId]/preview/image", () => {
  beforeEach(() => {
    mocks.readPageImage.mockResolvedValue({
      bytes: new Uint8Array(Buffer.from("png-bytes")),
      contentType: "image/png",
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("serves the stored preview image to the owner", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      ownerTokenSalt: SALT,
      previewStorageKey: `interviews/${INTERVIEW_ID}/previews/preview.png`,
    });

    const { GET } = await import(
      "@/app/api/interviews/[interviewId]/preview/image/route"
    );
    const response = await GET(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview/image`, {
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toContain("private");
  });

  it("hides the preview image from non-owners", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      ownerTokenSalt: SALT,
      previewStorageKey: `interviews/${INTERVIEW_ID}/previews/preview.png`,
    });

    const { GET } = await import(
      "@/app/api/interviews/[interviewId]/preview/image/route"
    );
    const response = await GET(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview/image`),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(404);
  });

  it("returns 404 when no preview has been generated", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      ownerTokenSalt: SALT,
      previewStorageKey: null,
    });

    const { GET } = await import(
      "@/app/api/interviews/[interviewId]/preview/image/route"
    );
    const response = await GET(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview/image`, {
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(404);
  });

  it("returns 404 when the stored preview key belongs to another interview", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      ownerTokenSalt: SALT,
      previewStorageKey: "interviews/clxotherinterview123456789/previews/preview.png",
    });

    const { GET } = await import(
      "@/app/api/interviews/[interviewId]/preview/image/route"
    );
    const response = await GET(
      new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/preview/image`, {
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
    );

    expect(response.status).toBe(404);
    expect(mocks.readPageImage).not.toHaveBeenCalled();
  });
});
