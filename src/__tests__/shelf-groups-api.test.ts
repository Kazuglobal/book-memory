import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  shelfCreate: vi.fn(),
  shelfFindUnique: vi.fn(),
  shelfUpdate: vi.fn(),
  interviewCreate: vi.fn(),
  interviewTurnCreate: vi.fn(),
  transaction: vi.fn(),
  generateFirstQuestion: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shelf: {
      create: mocks.shelfCreate,
      findUnique: mocks.shelfFindUnique,
      update: mocks.shelfUpdate,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("@/lib/geminiText", () => ({
  generateFirstQuestion: mocks.generateFirstQuestion,
}));

const SHELF_ID = "clxshelfidvalidabcde1234";
const SALT = "salt-1234";
const JOIN_TOKEN = "550e8400-e29b-41d4-a716-446655440000";

describe("shelf class/group API routes", () => {
  afterEach(async () => {
    vi.clearAllMocks();
    const { resetRateLimitStateForTests } = await import("@/lib/rateLimit");
    resetRateLimitStateForTests();
    vi.resetModules();
  });

  it("persists normalized class/group tabs on POST /api/shelves and rejects too many", async () => {
    mocks.shelfCreate.mockResolvedValue({
      id: SHELF_ID,
      name: "同窓会 2026",
      eventDate: null,
      answerDeadline: null,
      description: null,
      groupsJson: JSON.stringify(["3年A組", "3年B組", "3年C組"]),
      joinToken: JOIN_TOKEN,
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
    });

    const { POST } = await import("@/app/api/shelves/route");
    const okRes = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({
          name: "同窓会 2026",
          groups: ["3年A組", " 3年B組 ", "3年A組", "3年C組"],
        }),
      })
    );
    const okJson = await okRes.json();

    expect(okRes.status).toBe(200);
    expect(mocks.shelfCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: "同窓会 2026",
        groupsJson: JSON.stringify(["3年A組", "3年B組", "3年C組"]),
      }),
    });
    expect(okJson.data.shelf.groups).toEqual(["3年A組", "3年B組", "3年C組"]);

    const badRes = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({
          name: "同窓会 2026",
          groups: Array.from({ length: 13 }, (_, i) => `組${i + 1}`),
        }),
      })
    );
    expect(badRes.status).toBe(400);
  });

  it("updates and clears class/group tabs via PATCH /api/shelves/[shelfId]", async () => {
    const { createShelfOwnerCookie } = await import("@/lib/shelfOwnership");
    const cookie = createShelfOwnerCookie(SHELF_ID, SALT);

    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfUpdate.mockResolvedValue({
      id: SHELF_ID,
      name: "同窓会 2026",
      eventDate: null,
      answerDeadline: null,
      description: null,
      groupsJson: JSON.stringify(["3年A組", "3年B組"]),
      joinToken: JOIN_TOKEN,
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
    });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const res = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        headers: { cookie: `${cookie.name}=${cookie.value}` },
        body: JSON.stringify({ groups: ["3年A組", "3年B組"] }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(mocks.shelfUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { groupsJson: JSON.stringify(["3年A組", "3年B組"]) },
      })
    );
    expect(json.data.shelf.groups).toEqual(["3年A組", "3年B組"]);
  });

  it("requires and persists a valid groupName when joining a grouped shelf via POST /api/interviews", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: SHELF_ID,
      groupsJson: JSON.stringify(["3年A組", "3年B組"]),
    });
    mocks.generateFirstQuestion.mockResolvedValue("こんにちは！");
    mocks.interviewCreate.mockResolvedValue({ id: "int_1" });
    mocks.transaction.mockImplementation(async (callback) =>
      callback({
        interview: { create: mocks.interviewCreate },
        interviewTurn: { create: mocks.interviewTurnCreate },
      })
    );

    const { POST } = await import("@/app/api/interviews/route");

    const missingGroup = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({ shelfToken: JOIN_TOKEN, authorName: "山田太郎" }),
      })
    );
    expect(missingGroup.status).toBe(400);

    const wrongGroup = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({ shelfToken: JOIN_TOKEN, authorName: "山田太郎", groupName: "3年Z組" }),
      })
    );
    expect(wrongGroup.status).toBe(400);

    const valid = await POST(
      new Request("http://localhost/api/interviews", {
        method: "POST",
        body: JSON.stringify({ shelfToken: JOIN_TOKEN, authorName: "山田太郎", groupName: "3年B組" }),
      })
    );
    expect(valid.status).toBe(200);
    expect(mocks.interviewCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        shelfId: SHELF_ID,
        authorName: "山田太郎",
        groupName: "3年B組",
      }),
    });
  });
});
