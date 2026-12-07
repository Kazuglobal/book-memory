import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  shelfFindUnique: vi.fn(),
  shelfUpdate: vi.fn(),
  shelfDelete: vi.fn(),
  shelfBookDeleteMany: vi.fn(),
  shelfPackFindMany: vi.fn(),
  shelfPackDeleteMany: vi.fn(),
  stripeSessionRetrieve: vi.fn(),
  interviewUpdateMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: { retrieve: mocks.stripeSessionRetrieve },
    },
  }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shelf: {
      findUnique: mocks.shelfFindUnique,
      update: mocks.shelfUpdate,
    },
    shelfBook: {
      deleteMany: mocks.shelfBookDeleteMany,
    },
    shelfPack: {
      findMany: mocks.shelfPackFindMany,
    },
    $transaction: mocks.transaction,
  },
}));

const SHELF_ID = "clxshelfidvalidabcde1234";
const BOOK_ID = "clxbookidvalidabcde12345";
const SALT = "salt-1234";

async function ownerCookieHeader(): Promise<string> {
  const { createShelfOwnerCookie } = await import("@/lib/shelfOwnership");
  const cookie = createShelfOwnerCookie(SHELF_ID, SALT);
  return `${cookie.name}=${cookie.value}`;
}

describe("shelf management APIs (audit M-6)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("renames a shelf for the owner", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfUpdate.mockResolvedValue({
      id: SHELF_ID,
      name: "新しい名前",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
    });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ name: "新しい名前" }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfUpdate).toHaveBeenCalledWith({
      where: { id: SHELF_ID },
      data: { name: "新しい名前" },
      select: {
        id: true,
        name: true,
        eventDate: true,
        answerDeadline: true,
        description: true,
        groupsJson: true,
        joinToken: true,
        shareUuid: true,
      },
    });
    expect(json.success).toBe(true);
    expect(json.data.shelf.name).toBe("新しい名前");
  });

  it("updates the event date and organizer message for the owner", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfUpdate.mockResolvedValue({
      id: SHELF_ID,
      name: "同期会",
      eventDate: new Date("2026-08-15T00:00:00.000Z"),
      description: "当日までに読んでおいてね",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
    });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({
          eventDate: "2026-08-15",
          description: "当日までに読んでおいてね",
        }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfUpdate).toHaveBeenCalledWith({
      where: { id: SHELF_ID },
      data: {
        eventDate: new Date("2026-08-15T00:00:00.000Z"),
        description: "当日までに読んでおいてね",
      },
      select: {
        id: true,
        name: true,
        eventDate: true,
        answerDeadline: true,
        description: true,
        groupsJson: true,
        joinToken: true,
        shareUuid: true,
      },
    });
    expect(json.data.shelf.eventDate).toBe("2026-08-15T00:00:00.000Z");
    expect(json.data.shelf.description).toBe("当日までに読んでおいてね");
  });

  it("clears the event date and organizer message with null", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfUpdate.mockResolvedValue({
      id: SHELF_ID,
      name: "同期会",
      eventDate: null,
      description: null,
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
    });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ eventDate: null, description: null }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfUpdate).toHaveBeenCalledWith({
      where: { id: SHELF_ID },
      data: { eventDate: null, description: null },
      select: {
        id: true,
        name: true,
        eventDate: true,
        answerDeadline: true,
        description: true,
        groupsJson: true,
        joinToken: true,
        shareUuid: true,
      },
    });
    expect(json.data.shelf.eventDate).toBeNull();
    expect(json.data.shelf.description).toBeNull();
  });

  it("updates the answer deadline for the owner", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfUpdate.mockResolvedValue({
      id: SHELF_ID,
      name: "同期会",
      eventDate: new Date("2026-08-15T00:00:00.000Z"),
      answerDeadline: new Date("2026-08-10T00:00:00.000Z"),
      description: null,
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
    });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ answerDeadline: "2026-08-10" }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfUpdate).toHaveBeenCalledWith({
      where: { id: SHELF_ID },
      data: { answerDeadline: new Date("2026-08-10T00:00:00.000Z") },
      select: {
        id: true,
        name: true,
        eventDate: true,
        answerDeadline: true,
        description: true,
        groupsJson: true,
        joinToken: true,
        shareUuid: true,
      },
    });
    expect(json.data.shelf.answerDeadline).toBe("2026-08-10T00:00:00.000Z");
  });

  it("rejects an invalid answer deadline in shelf updates", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ answerDeadline: "8月10日" }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );

    expect(response.status).toBe(400);
    expect(mocks.shelfUpdate).not.toHaveBeenCalled();
  });

  it("rejects an invalid event date in shelf updates", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ eventDate: "8月15日" }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shelfUpdate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "開催日の形式が正しくありません",
    });
  });

  it("rotates the join token on request", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfUpdate.mockResolvedValue({
      id: SHELF_ID,
      name: "同期会",
      joinToken: "770e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
    });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        headers: { cookie: await ownerCookieHeader() },
        body: JSON.stringify({ rotateJoinToken: true }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );

    expect(response.status).toBe(200);
    expect(mocks.shelfUpdate).toHaveBeenCalledWith({
      where: { id: SHELF_ID },
      data: { joinToken: expect.any(String) },
      select: {
        id: true,
        name: true,
        eventDate: true,
        answerDeadline: true,
        description: true,
        groupsJson: true,
        joinToken: true,
        shareUuid: true,
      },
    });
  });

  it("hides shelf management from non-owners", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });

    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "乗っ取り" }),
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(mocks.shelfUpdate).not.toHaveBeenCalled();
    expect(json).toEqual({ success: false, error: "本棚が見つかりません" });
  });

  it("rejects invalid shelf IDs before querying", async () => {
    const { PATCH } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await PATCH(
      new Request("http://localhost/api/shelves/not-a-cuid", {
        method: "PATCH",
        body: JSON.stringify({ name: "x" }),
      }),
      { params: Promise.resolve({ shelfId: "not-a-cuid" }) }
    );

    expect(response.status).toBe(404);
    expect(mocks.shelfFindUnique).not.toHaveBeenCalled();
  });

  it("deletes a shelf for the owner, detaching interviews and shelf entries", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfPackFindMany.mockResolvedValue([]);
    mocks.transaction.mockImplementation(async (callback) =>
      callback({
        interview: { updateMany: mocks.interviewUpdateMany },
        shelfBook: { deleteMany: mocks.shelfBookDeleteMany },
        shelfPack: { deleteMany: mocks.shelfPackDeleteMany },
        shelf: { delete: mocks.shelfDelete },
      })
    );

    const { DELETE } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await DELETE(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "DELETE",
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.interviewUpdateMany).toHaveBeenCalledWith({
      where: { shelfId: SHELF_ID },
      data: { shelfId: null, groupName: null },
    });
    expect(mocks.shelfBookDeleteMany).toHaveBeenCalledWith({ where: { shelfId: SHELF_ID } });
    expect(mocks.shelfPackDeleteMany).toHaveBeenCalledWith({
      where: { shelfId: SHELF_ID, id: { in: [] }, status: { not: "paid" } },
    });
    expect(mocks.shelfDelete).toHaveBeenCalledWith({ where: { id: SHELF_ID } });
    expect(json).toEqual({ success: true, data: { deleted: true } });
  });

  it("refuses to delete a shelf that has a paid pack", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfPackFindMany.mockResolvedValue([
      { id: "pack_1", status: "paid", createdAt: new Date() },
    ]);

    const { DELETE } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await DELETE(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "DELETE",
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("refuses to delete a shelf that has a recent (still payable) pending pack", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfPackFindMany.mockResolvedValue([
      {
        id: "pack_recent",
        status: "pending",
        stripeSessionId: "cs_open",
        createdAt: new Date(),
      },
    ]);
    mocks.stripeSessionRetrieve.mockResolvedValue({
      id: "cs_open",
      status: "open",
      payment_status: "unpaid",
    });

    const { DELETE } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await DELETE(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "DELETE",
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("deletes a shelf whose only pending checkout is confirmed expired by Stripe", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfPackFindMany.mockResolvedValue([
      {
        id: "pack_stale",
        status: "pending",
        stripeSessionId: "cs_expired",
        createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
      },
    ]);
    mocks.stripeSessionRetrieve.mockResolvedValue({
      id: "cs_expired",
      status: "expired",
      payment_status: "unpaid",
    });
    mocks.transaction.mockImplementation(async (callback) =>
      callback({
        interview: { updateMany: mocks.interviewUpdateMany },
        shelfBook: { deleteMany: mocks.shelfBookDeleteMany },
        shelfPack: { deleteMany: mocks.shelfPackDeleteMany },
        shelf: { delete: mocks.shelfDelete },
      })
    );

    const { DELETE } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await DELETE(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "DELETE",
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledOnce();
    // the stale pending row is swept together with the shelf
    expect(mocks.shelfPackDeleteMany).toHaveBeenCalledWith({
      where: {
        shelfId: SHELF_ID,
        id: { in: ["pack_stale"] },
        status: { not: "paid" },
      },
    });
    expect(json).toEqual({ success: true, data: { deleted: true } });
  });

  it("refuses deletion when an old pending checkout completed before its webhook arrived", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });
    mocks.shelfPackFindMany.mockResolvedValue([
      {
        id: "pack_paid_at_stripe",
        status: "pending",
        stripeSessionId: "cs_paid",
        createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
      },
    ]);
    mocks.stripeSessionRetrieve.mockResolvedValue({
      id: "cs_paid",
      status: "complete",
      payment_status: "paid",
    });

    const { DELETE } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await DELETE(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, {
        method: "DELETE",
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("refuses shelf deletion without the owner cookie", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });

    const { DELETE } = await import("@/app/api/shelves/[shelfId]/route");
    const response = await DELETE(
      new Request(`http://localhost/api/shelves/${SHELF_ID}`, { method: "DELETE" }),
      { params: Promise.resolve({ shelfId: SHELF_ID }) }
    );

    expect(response.status).toBe(404);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("removes a single book from the shelf for the owner", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });

    const { DELETE } = await import(
      "@/app/api/shelves/[shelfId]/books/[bookId]/route"
    );
    const response = await DELETE(
      new Request(`http://localhost/api/shelves/${SHELF_ID}/books/${BOOK_ID}`, {
        method: "DELETE",
        headers: { cookie: await ownerCookieHeader() },
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID, bookId: BOOK_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfBookDeleteMany).toHaveBeenCalledWith({
      where: { shelfId: SHELF_ID, bookId: BOOK_ID },
    });
    expect(json).toEqual({ success: true, data: { removed: true } });
  });

  it("refuses book removal without the owner cookie", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: SHELF_ID, ownerTokenSalt: SALT });

    const { DELETE } = await import(
      "@/app/api/shelves/[shelfId]/books/[bookId]/route"
    );
    const response = await DELETE(
      new Request(`http://localhost/api/shelves/${SHELF_ID}/books/${BOOK_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ shelfId: SHELF_ID, bookId: BOOK_ID }) }
    );

    expect(response.status).toBe(404);
    expect(mocks.shelfBookDeleteMany).not.toHaveBeenCalled();
  });
});
