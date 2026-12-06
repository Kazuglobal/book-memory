import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateFirstQuestion: vi.fn(),
  interviewCreate: vi.fn(),
  interviewTurnCreate: vi.fn(),
  shelfFindUnique: vi.fn(),
  prismaTransaction: vi.fn(),
  randomUUID: vi.fn(),
}));

vi.mock("@/lib/geminiText", () => ({
  generateFirstQuestion: mocks.generateFirstQuestion,
}));

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return {
    ...actual,
    randomUUID: mocks.randomUUID,
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: mocks.prismaTransaction,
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

  function mockTransaction() {
    mocks.prismaTransaction.mockImplementation(async (callback) =>
      callback({
        interview: {
          create: mocks.interviewCreate,
        },
        interviewTurn: {
          create: mocks.interviewTurnCreate,
        },
      })
    );
  }

  it("creates a regular interview without shelf metadata", async () => {
    mocks.randomUUID.mockReturnValue("owner-salt-1");
    mockTransaction();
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
    expect(mocks.prismaTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.interviewCreate).toHaveBeenCalledWith({
      data: {
        ownerTokenSalt: "owner-salt-1",
      },
    });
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
    expect(response.headers.get("set-cookie") ?? "").toContain(
      "ehon_interview_owner_interview_1="
    );
  });

  it("creates a regular interview even when the request body is empty", async () => {
    mocks.randomUUID.mockReturnValue("owner-salt-empty");
    mockTransaction();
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
    expect(mocks.prismaTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.interviewCreate).toHaveBeenCalledWith({
      data: {
        ownerTokenSalt: "owner-salt-empty",
      },
    });
    expect(json).toEqual({
      success: true,
      data: {
        interviewId: "interview_empty",
        firstQuestion: "最初の質問",
      },
    });
  });

  it("creates a shelf-linked interview with authorName", async () => {
    mocks.randomUUID.mockReturnValue("owner-salt-shelf");
    mockTransaction();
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
      // groupsJson: a shelf with class/group tabs requires the participant to pick one.
      select: { id: true, groupsJson: true },
    });
    expect(mocks.interviewCreate).toHaveBeenCalledWith({
      data: {
        shelfId: "shelf_1",
        authorName: "山田太郎",
        ownerTokenSalt: "owner-salt-shelf",
      },
    });
    expect(response.headers.get("set-cookie") ?? "").toContain(
      "ehon_interview_owner_interview_2="
    );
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

  it("returns the English error message when the NEXT_LOCALE cookie is en", async () => {
    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        headers: { cookie: "NEXT_LOCALE=en" },
        body: JSON.stringify({
          shelfToken: "550e8400-e29b-41d4-a716-446655440000",
          authorName: "   ",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "Please enter a participant name.",
    });
  });

  it("rejects shelf participation when authorName is too long", async () => {
    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({
          shelfToken: "550e8400-e29b-41d4-a716-446655440000",
          authorName: "あ".repeat(61),
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shelfFindUnique).not.toHaveBeenCalled();
    expect(mocks.interviewCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "参加者名は60文字以内で入力してください",
    });
  });

  it("passes the request locale to generateFirstQuestion when x-locale is en", async () => {
    mocks.randomUUID.mockReturnValue("owner-salt-locale-en");
    mockTransaction();
    mocks.generateFirstQuestion.mockResolvedValue("First question");
    mocks.interviewCreate.mockResolvedValue({ id: "interview_locale_en" });

    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        headers: { "x-locale": "en" },
        body: JSON.stringify({}),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.generateFirstQuestion).toHaveBeenCalledTimes(1);
    expect(mocks.generateFirstQuestion).toHaveBeenCalledWith("en");
  });

  it("passes ja to generateFirstQuestion when the request carries no locale", async () => {
    mocks.randomUUID.mockReturnValue("owner-salt-locale-ja");
    mockTransaction();
    mocks.generateFirstQuestion.mockResolvedValue("最初の質問");
    mocks.interviewCreate.mockResolvedValue({ id: "interview_locale_ja" });

    const { POST } = await import("@/app/api/interviews/route");
    const response = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({}),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.generateFirstQuestion).toHaveBeenCalledTimes(1);
    expect(mocks.generateFirstQuestion).toHaveBeenCalledWith("ja");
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
