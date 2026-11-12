import { beforeEach, describe, expect, it, vi } from "vitest";

// SUX-01: an answer was saved a second time whenever the first attempt had
// stored it but could not return the next question (AI error, lost response).

const mocks = vi.hoisted(() => ({
  generateNextQuestion: vi.fn(),
  interviewFindUnique: vi.fn(),
  interviewUpdate: vi.fn(),
  turnCreate: vi.fn(),
  turnUpdate: vi.fn(),
}));

vi.mock("@/lib/geminiText", () => ({
  generateNextQuestion: mocks.generateNextQuestion,
}));

vi.mock("@/lib/interviewOwnership", () => ({
  ensureInterviewOwnerAccess: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/lib/rateLimit", () => ({
  checkInterviewTurnRateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })),
  getClientKey: () => "test-client",
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: {
      findUnique: mocks.interviewFindUnique,
      update: mocks.interviewUpdate,
    },
    interviewTurn: {
      create: mocks.turnCreate,
      update: mocks.turnUpdate,
    },
  },
}));

const INTERVIEW_ID = "cinterviewretry0000000001";

type Turn = { id: string; turnIndex: number; role: "assistant" | "user"; content: string };

function question(turnIndex: number, content = `質問${turnIndex}`): Turn {
  return { id: `turn_${turnIndex}`, turnIndex, role: "assistant", content };
}

function answer(turnIndex: number, content: string): Turn {
  return { id: `turn_${turnIndex}`, turnIndex, role: "user", content };
}

function mockInterview(turns: Turn[], status = "active") {
  mocks.interviewFindUnique.mockResolvedValue({
    id: INTERVIEW_ID,
    status,
    ownerTokenSalt: "salt",
    turns,
  });
}

async function postAnswer(body: Record<string, unknown>) {
  const { POST } = await import("@/app/api/interviews/[interviewId]/turns/route");
  const response = await POST(
    new Request(`http://localhost/api/interviews/${INTERVIEW_ID}/turns`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ interviewId: INTERVIEW_ID }) }
  );
  return { response, json: await response.json() };
}

function createdRoles(): string[] {
  return mocks.turnCreate.mock.calls.map(([args]) => `${args.data.role}@${args.data.turnIndex}`);
}

describe("answer retries do not save the answer twice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.turnCreate.mockImplementation(async ({ data }) => ({ id: `turn_${data.turnIndex}`, ...data }));
    mocks.turnUpdate.mockImplementation(async ({ where, data }) => ({
      id: where.id,
      turnIndex: 1,
      role: "user",
      ...data,
    }));
    mocks.generateNextQuestion.mockResolvedValue("次の質問");
  });

  it("saves the answer and the next question on a first attempt", async () => {
    mockInterview([question(0)]);

    const { response, json } = await postAnswer({ content: "校庭の桜", turnIndex: 1 });

    expect(response.status).toBe(200);
    expect(createdRoles()).toEqual(["user@1", "assistant@2"]);
    expect(json.data.userTurn).toMatchObject({ turnIndex: 1, content: "校庭の桜" });
    expect(json.data.assistantTurn).toMatchObject({ turnIndex: 2, content: "次の質問" });
  });

  it("reuses an answer whose next question could not be made", async () => {
    // The earlier attempt stored the answer, then the AI call failed.
    mockInterview([question(0), answer(1, "校庭の桜")]);

    const { response, json } = await postAnswer({ content: "校庭の桜", turnIndex: 1 });

    expect(response.status).toBe(200);
    expect(createdRoles()).toEqual(["assistant@2"]);
    expect(mocks.turnUpdate).not.toHaveBeenCalled();
    expect(json.data.userTurn).toMatchObject({ turnIndex: 1, content: "校庭の桜" });
    expect(json.data.assistantTurn).toMatchObject({ turnIndex: 2 });
  });

  it("reuses it for a client that does not send turnIndex", async () => {
    mockInterview([question(0), answer(1, "校庭の桜")]);

    const { response } = await postAnswer({ content: "校庭の桜" });

    expect(response.status).toBe(200);
    expect(createdRoles()).toEqual(["assistant@2"]);
  });

  it("keeps the edited text when the reader changed the answer before retrying", async () => {
    mockInterview([question(0), answer(1, "校庭の桜")]);

    const { response, json } = await postAnswer({ content: "校庭の大きな桜", turnIndex: 1 });

    expect(response.status).toBe(200);
    expect(mocks.turnUpdate).toHaveBeenCalledWith({
      where: { id: "turn_1" },
      data: { content: "校庭の大きな桜" },
    });
    expect(createdRoles()).toEqual(["assistant@2"]);
    expect(json.data.userTurn).toMatchObject({ turnIndex: 1, content: "校庭の大きな桜" });
  });

  it("answers again with the saved pair when only the response was lost", async () => {
    mockInterview([question(0), answer(1, "校庭の桜"), question(2, "それはいつ頃ですか")]);

    const { response, json } = await postAnswer({ content: "校庭の桜", turnIndex: 1 });

    expect(response.status).toBe(200);
    expect(mocks.turnCreate).not.toHaveBeenCalled();
    expect(mocks.generateNextQuestion).not.toHaveBeenCalled();
    expect(json.data.userTurn).toMatchObject({ turnIndex: 1, content: "校庭の桜" });
    expect(json.data.assistantTurn).toMatchObject({ turnIndex: 2, content: "それはいつ頃ですか" });
    expect(json.data.isComplete).toBe(false);
  });

  it("answers again for the last answer of an interview that already closed", async () => {
    mockInterview([question(0), answer(1, "校庭の桜")], "completed");

    const { response, json } = await postAnswer({ content: "校庭の桜", turnIndex: 1 });

    expect(response.status).toBe(200);
    expect(mocks.turnCreate).not.toHaveBeenCalled();
    expect(json.data).toMatchObject({ assistantTurn: null, isComplete: true });
  });

  it("refuses a different answer for a question that was already answered", async () => {
    // A second tab that still shows the earlier question.
    mockInterview([question(0), answer(1, "校庭の桜"), question(2)]);

    const { response, json } = await postAnswer({ content: "別の話", turnIndex: 1 });

    expect(response.status).toBe(409);
    expect(json.success).toBe(false);
    expect(mocks.turnCreate).not.toHaveBeenCalled();
    expect(mocks.turnUpdate).not.toHaveBeenCalled();
  });

  it("still saves a new answer when no turnIndex is sent and the last turn is a question", async () => {
    mockInterview([question(0), answer(1, "校庭の桜"), question(2)]);

    const { response } = await postAnswer({ content: "校庭の桜" });

    expect(response.status).toBe(200);
    expect(createdRoles()).toEqual(["user@3", "assistant@4"]);
  });

  it("closes the interview from a reused last answer", async () => {
    // 7 questions answered; the last answer was stored but closing failed.
    const turns: Turn[] = [];
    for (let i = 0; i < 7; i += 1) {
      turns.push(question(i * 2), answer(i * 2 + 1, `答え${i}`));
    }
    mockInterview(turns);

    const { response, json } = await postAnswer({ content: "答え6", turnIndex: 13 });

    expect(response.status).toBe(200);
    expect(mocks.turnCreate).not.toHaveBeenCalled();
    expect(mocks.interviewUpdate).toHaveBeenCalledWith({
      where: { id: INTERVIEW_ID },
      data: { status: "completed" },
    });
    expect(json.data).toMatchObject({ assistantTurn: null, isComplete: true });
  });
});
