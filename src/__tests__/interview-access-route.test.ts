import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  interviewUpdate: vi.fn(),
  interviewTurnFindMany: vi.fn(),
  interviewTurnCreate: vi.fn(),
  ensureInterviewOwnerAccess: vi.fn(),
  generateNextQuestion: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: {
      findUnique: mocks.interviewFindUnique,
      update: mocks.interviewUpdate,
    },
    interviewTurn: {
      findMany: mocks.interviewTurnFindMany,
      create: mocks.interviewTurnCreate,
    },
  },
}));

vi.mock("@/lib/interviewOwnership", () => ({
  ensureInterviewOwnerAccess: mocks.ensureInterviewOwnerAccess,
}));

vi.mock("@/lib/geminiText", () => ({
  generateNextQuestion: mocks.generateNextQuestion,
}));

describe("interview private API access", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 404 for GET /api/interviews/[interviewId] without owner cookie", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      ownerTokenSalt: "salt",
      turns: [],
    });
    mocks.ensureInterviewOwnerAccess.mockResolvedValue({ ok: false });

    const { GET } = await import("@/app/api/interviews/[interviewId]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "インタビューが見つかりません",
    });
  });

  it("returns 404 for PATCH /api/interviews/[interviewId] without owner cookie", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "active",
      ownerTokenSalt: "salt",
      turns: [
        { role: "assistant", turnIndex: 0, content: "質問" },
        { role: "user", turnIndex: 1, content: "回答" },
        { role: "assistant", turnIndex: 2, content: "質問2" },
        { role: "user", turnIndex: 3, content: "回答2" },
      ],
    });
    mocks.ensureInterviewOwnerAccess.mockResolvedValue({ ok: false });

    const { PATCH } = await import("@/app/api/interviews/[interviewId]/route");
    const response = await PATCH(new Request("http://localhost", { method: "PATCH" }), {
      params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "インタビューが見つかりません",
    });
    expect(mocks.interviewUpdate).not.toHaveBeenCalled();
  });

  it("rejects cross-origin PATCH /api/interviews/[interviewId] before touching the database", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://app.example.com");

    const { PATCH } = await import("@/app/api/interviews/[interviewId]/route");
    const response = await PATCH(
      new Request("https://app.example.com/api/interviews/clxinterviewabcdefghij", {
        method: "PATCH",
        headers: { origin: "https://evil.example" },
      }),
      { params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }) }
    );

    expect(response.status).toBe(403);
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
    expect(mocks.interviewUpdate).not.toHaveBeenCalled();
  });

  it("returns 404 for GET /api/interviews/[interviewId]/turns without owner cookie", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      ownerTokenSalt: "salt",
    });
    mocks.ensureInterviewOwnerAccess.mockResolvedValue({ ok: false });

    const { GET } = await import("@/app/api/interviews/[interviewId]/turns/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "インタビューが見つかりません",
    });
    expect(mocks.interviewTurnFindMany).not.toHaveBeenCalled();
  });

  it("returns 404 for POST /api/interviews/[interviewId]/turns without owner cookie", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "active",
      ownerTokenSalt: "salt",
      turns: [],
    });
    mocks.ensureInterviewOwnerAccess.mockResolvedValue({ ok: false });

    const { POST } = await import("@/app/api/interviews/[interviewId]/turns/route");
    const response = await POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ content: "回答です" }),
      }),
      {
        params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
      }
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "インタビューが見つかりません",
    });
    expect(mocks.interviewTurnCreate).not.toHaveBeenCalled();
    expect(mocks.generateNextQuestion).not.toHaveBeenCalled();
  });

  it("passes the request locale to generateNextQuestion when x-locale is en", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "active",
      ownerTokenSalt: "salt",
      turns: [{ id: "turn_0", turnIndex: 0, role: "assistant", content: "質問" }],
    });
    mocks.ensureInterviewOwnerAccess.mockResolvedValue({ ok: true });
    mocks.interviewTurnCreate
      .mockResolvedValueOnce({
        id: "turn_1",
        turnIndex: 1,
        role: "user",
        content: "回答です",
      })
      .mockResolvedValueOnce({
        id: "turn_2",
        turnIndex: 2,
        role: "assistant",
        content: "Next question",
      });
    mocks.generateNextQuestion.mockResolvedValue("Next question");

    const { POST } = await import("@/app/api/interviews/[interviewId]/turns/route");
    const response = await POST(
      new Request("http://localhost", {
        method: "POST",
        headers: { "x-locale": "en" },
        body: JSON.stringify({ content: "回答です" }),
      }),
      {
        params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
      }
    );

    expect(response.status).toBe(200);
    expect(mocks.generateNextQuestion).toHaveBeenCalledTimes(1);
    expect(mocks.generateNextQuestion).toHaveBeenCalledWith(
      [
        { id: "turn_0", turnIndex: 0, role: "assistant", content: "質問" },
        { id: "turn_1", turnIndex: 1, role: "user", content: "回答です" },
      ],
      "en"
    );
  });

  it("passes ja to generateNextQuestion when the request carries no locale", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "active",
      ownerTokenSalt: "salt",
      turns: [{ id: "turn_0", turnIndex: 0, role: "assistant", content: "質問" }],
    });
    mocks.ensureInterviewOwnerAccess.mockResolvedValue({ ok: true });
    mocks.interviewTurnCreate
      .mockResolvedValueOnce({
        id: "turn_1",
        turnIndex: 1,
        role: "user",
        content: "回答です",
      })
      .mockResolvedValueOnce({
        id: "turn_2",
        turnIndex: 2,
        role: "assistant",
        content: "次の質問",
      });
    mocks.generateNextQuestion.mockResolvedValue("次の質問");

    const { POST } = await import("@/app/api/interviews/[interviewId]/turns/route");
    const response = await POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ content: "回答です" }),
      }),
      {
        params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
      }
    );

    expect(response.status).toBe(200);
    expect(mocks.generateNextQuestion).toHaveBeenCalledTimes(1);
    expect(mocks.generateNextQuestion).toHaveBeenCalledWith(
      [
        { id: "turn_0", turnIndex: 0, role: "assistant", content: "質問" },
        { id: "turn_1", turnIndex: 1, role: "user", content: "回答です" },
      ],
      "ja"
    );
  });

  it("rejects malformed turn content before touching the database", async () => {
    const { POST } = await import("@/app/api/interviews/[interviewId]/turns/route");
    const response = await POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ content: { nested: "bad" } }),
      }),
      {
        params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
      }
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "回答を入力してください",
    });
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
    expect(mocks.interviewTurnCreate).not.toHaveBeenCalled();
  });

  it("restores invalid-id validation for GET /api/interviews/[interviewId]/turns", async () => {
    const { GET } = await import("@/app/api/interviews/[interviewId]/turns/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ interviewId: "bad-id" }),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "無効なIDです",
    });
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
  });

  it("keeps legacy interviews locked when ownerTokenSalt is missing", async () => {
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      ownerTokenSalt: null,
      turns: [],
    });
    mocks.ensureInterviewOwnerAccess.mockResolvedValue({ ok: false });

    const { GET } = await import("@/app/api/interviews/[interviewId]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("set-cookie")).toBeNull();
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "インタビューが見つかりません",
    });
  });
});
