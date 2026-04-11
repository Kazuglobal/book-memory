import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateFirstQuestion: vi.fn(),
  interviewCreate: vi.fn(),
  interviewTurnCreate: vi.fn(),
  shelfFindUnique: vi.fn(),
}));

vi.mock("@/lib/geminiText", () => ({
  generateFirstQuestion: mocks.generateFirstQuestion,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: {
      create: mocks.interviewCreate,
    },
    interviewTurn: {
      create: mocks.interviewTurnCreate,
    },
    shelf: {
      findUnique: mocks.shelfFindUnique,
    },
  },
}));

describe("interviews route", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("creates a regular interview without shelf metadata", async () => {
    mocks.generateFirstQuestion.mockResolvedValue("最初の質問");
    mocks.interviewCreate.mockResolvedValue({ id: "interview_1" });

    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({}),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.interviewCreate).toHaveBeenCalledWith({ data: {} });
    expect(mocks.interviewTurnCreate).toHaveBeenCalledWith({
      data: {
        interviewId: "interview_1",
        turnIndex: 0,
        role: "assistant",
        content: "最初の質問",
      },
    });
    expect(json).toEqual({
      success: true,
      data: {
        interviewId: "interview_1",
        firstQuestion: "最初の質問",
      },
    });
  });

  it("creates a regular interview even when the request body is empty", async () => {
    mocks.generateFirstQuestion.mockResolvedValue("最初の質問");
    mocks.interviewCreate.mockResolvedValue({ id: "interview_empty" });

    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.interviewCreate).toHaveBeenCalledWith({ data: {} });
    expect(json).toEqual({
      success: true,
      data: {
        interviewId: "interview_empty",
        firstQuestion: "最初の質問",
      },
    });
  });

  it("creates a shelf-linked interview with authorName", async () => {
    mocks.generateFirstQuestion.mockResolvedValue("最初の質問");
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
    });
    mocks.interviewCreate.mockResolvedValue({ id: "interview_2" });

    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({
          shelfToken: "550e8400-e29b-41d4-a716-446655440000",
          authorName: "山田太郎",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.shelfFindUnique).toHaveBeenCalledWith({
      where: { joinToken: "550e8400-e29b-41d4-a716-446655440000" },
      select: { id: true },
    });
    expect(mocks.interviewCreate).toHaveBeenCalledWith({
      data: {
        shelfId: "shelf_1",
        authorName: "山田太郎",
      },
    });
  });

  it("rejects shelf participation when authorName is blank", async () => {
    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({
          shelfToken: "550e8400-e29b-41d4-a716-446655440000",
          authorName: "   ",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shelfFindUnique).not.toHaveBeenCalled();
    expect(mocks.interviewCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "参加者名を入力してください",
    });
  });

  it("rejects an unknown shelfToken", async () => {
    mocks.shelfFindUnique.mockResolvedValue(null);

    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({
          shelfToken: "550e8400-e29b-41d4-a716-446655440000",
          authorName: "山田太郎",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(mocks.interviewCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "本棚が見つかりません",
    });
  });
});
