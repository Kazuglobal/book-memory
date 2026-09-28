import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VALID_UUID = "660e8400-e29b-41d4-a716-446655440000";
const VISITOR_ID = "visitor_12345";

const mocks = vi.hoisted(() => ({
  shareLinkFindUnique: vi.fn(),
  bookLikeCount: vi.fn(),
  bookLikeFindUnique: vi.fn(),
  bookLikeUpsert: vi.fn(),
  bookLikeDeleteMany: vi.fn(),
  bookCommentCount: vi.fn(),
  bookCommentFindMany: vi.fn(),
  bookCommentCreate: vi.fn(),
  bookFindUnique: vi.fn(),
  moderateShareComment: vi.fn(),
  getClientKey: vi.fn(),
  checkShareCommentRateLimit: vi.fn(),
  checkShareLikeRateLimit: vi.fn(),
  checkShareEngagementRateLimit: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shareLink: {
      findUnique: mocks.shareLinkFindUnique,
    },
    bookLike: {
      count: mocks.bookLikeCount,
      findUnique: mocks.bookLikeFindUnique,
      upsert: mocks.bookLikeUpsert,
      deleteMany: mocks.bookLikeDeleteMany,
    },
    book: {
      findUnique: mocks.bookFindUnique,
    },
    bookComment: {
      count: mocks.bookCommentCount,
      findMany: mocks.bookCommentFindMany,
      create: mocks.bookCommentCreate,
    },
  },
}));

vi.mock("@/lib/appConfig", () => ({
  getBookEngagementSecret: () => "test_book_engagement_secret_32_chars",
}));

vi.mock("@/lib/geminiText", () => ({
  moderateShareComment: mocks.moderateShareComment,
}));

vi.mock("@/lib/rateLimit", () => ({
  getClientKey: mocks.getClientKey,
  checkShareCommentRateLimit: mocks.checkShareCommentRateLimit,
  checkShareLikeRateLimit: mocks.checkShareLikeRateLimit,
  checkShareEngagementRateLimit: mocks.checkShareEngagementRateLimit,
}));

function mockShareLink(
  overrides: Partial<{
    isPublic: boolean;
    expiresAt: Date;
    book: { id: string };
  }> = {},
) {
  mocks.shareLinkFindUnique.mockResolvedValue({
    isPublic: true,
    expiresAt: new Date("2099-05-10T00:00:00.000Z"),
    book: { id: "book_1" },
    ...overrides,
  });
}

describe("share engagement APIs", () => {
  beforeEach(() => {
    mocks.getClientKey.mockReturnValue("198.51.100.10");
    mocks.checkShareCommentRateLimit.mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
    });
    mocks.checkShareLikeRateLimit.mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
    });
    mocks.checkShareEngagementRateLimit.mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns engagement counts and hashes the viewer id for viewerLiked", async () => {
    mockShareLink();
    mocks.bookLikeCount.mockResolvedValue(2);
    mocks.bookCommentCount.mockResolvedValue(1);
    mocks.bookLikeFindUnique.mockResolvedValue({ id: "like_1" });
    mocks.bookCommentFindMany.mockResolvedValue([
      {
        id: "comment_1",
        displayName: "山田",
        body: "すてきな絵本でした",
        createdAt: new Date("2026-05-16T00:00:00.000Z"),
      },
    ]);

    const { GET } = await import("@/app/api/share/[uuid]/engagement/route");
    const response = await GET(
      new Request(
        `http://localhost/api/share/${VALID_UUID}/engagement?visitorId=${VISITOR_ID}`,
      ),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.bookLikeFindUnique).toHaveBeenCalledWith({
      where: {
        bookId_visitorIdHash: {
          bookId: "book_1",
          visitorIdHash: expect.any(String),
        },
      },
      select: { id: true },
    });
    const visitorIdHash =
      mocks.bookLikeFindUnique.mock.calls[0][0].where.bookId_visitorIdHash
        .visitorIdHash;
    expect(visitorIdHash).not.toBe(VISITOR_ID);
    expect(json).toEqual({
      success: true,
      data: {
        likeCount: 2,
        commentCount: 1,
        viewerLiked: true,
        comments: [
          {
            id: "comment_1",
            displayName: "山田",
            body: "すてきな絵本でした",
            createdAt: "2026-05-16T00:00:00.000Z",
          },
        ],
        // No ownership cookie: anonymous visitors never get delete controls.
        canModerate: false,
      },
    });
    // Anonymous visitors carry no ownership cookie: no moderation lookup.
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
  });

  it("reports canModerate for the book owner's cookie", async () => {
    vi.stubEnv("BOOK_OWNER_SECRET", "book-owner-token-1234567890abcdef");
    mockShareLink();
    mocks.bookLikeCount.mockResolvedValue(0);
    mocks.bookCommentCount.mockResolvedValue(0);
    mocks.bookLikeFindUnique.mockResolvedValue(null);
    mocks.bookCommentFindMany.mockResolvedValue([]);
    mocks.bookFindUnique.mockResolvedValue({
      ownerTokenSalt: "book_salt",
      shelfBooks: [],
    });
    const { createBookOwnerCookie } = await import("@/lib/bookOwnership");
    const cookie = createBookOwnerCookie("book_1", "book_salt");

    const { GET } = await import("@/app/api/share/[uuid]/engagement/route");
    const response = await GET(
      new Request(
        `http://localhost/api/share/${VALID_UUID}/engagement?visitorId=${VISITOR_ID}`,
        { headers: { cookie: `${cookie.name}=${cookie.value}` } },
      ),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data.canModerate).toBe(true);
    vi.unstubAllEnvs();
  });

  it("returns 429 with Retry-After when engagement reads are rate limited", async () => {
    mocks.checkShareEngagementRateLimit.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 42,
    });

    const { GET } = await import("@/app/api/share/[uuid]/engagement/route");
    const response = await GET(
      new Request(
        `http://localhost/api/share/${VALID_UUID}/engagement?visitorId=${VISITOR_ID}`,
      ),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(mocks.shareLinkFindUnique).not.toHaveBeenCalled();
  });

  it("rejects invalid engagement UUIDs before querying", async () => {
    const { GET } = await import("@/app/api/share/[uuid]/engagement/route");
    const response = await GET(
      new Request(
        "http://localhost/api/share/not-a-uuid/engagement?visitorId=visitor_12345",
      ),
      { params: Promise.resolve({ uuid: "not-a-uuid" }) },
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(mocks.shareLinkFindUnique).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "共有リンクが見つかりません",
    });
  });

  it("creates one like per browser visitor and returns the updated count", async () => {
    mockShareLink();
    mocks.bookLikeUpsert.mockResolvedValue({ id: "like_1" });
    mocks.bookLikeCount.mockResolvedValue(1);

    const { PUT } = await import("@/app/api/share/[uuid]/like/route");
    const response = await PUT(
      new Request(`http://localhost/api/share/${VALID_UUID}/like`, {
        method: "PUT",
        body: JSON.stringify({ visitorId: VISITOR_ID, liked: true }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.bookLikeUpsert).toHaveBeenCalledWith({
      where: {
        bookId_visitorIdHash: {
          bookId: "book_1",
          visitorIdHash: expect.any(String),
        },
      },
      update: {},
      create: {
        bookId: "book_1",
        visitorIdHash: expect.any(String),
      },
    });
    expect(json).toEqual({
      success: true,
      data: {
        likeCount: 1,
        viewerLiked: true,
      },
    });
  });

  it("removes a like when the viewer toggles it off", async () => {
    mockShareLink();
    mocks.bookLikeDeleteMany.mockResolvedValue({ count: 1 });
    mocks.bookLikeCount.mockResolvedValue(0);

    const { PUT } = await import("@/app/api/share/[uuid]/like/route");
    const response = await PUT(
      new Request(`http://localhost/api/share/${VALID_UUID}/like`, {
        method: "PUT",
        body: JSON.stringify({ visitorId: VISITOR_ID, liked: false }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.bookLikeDeleteMany).toHaveBeenCalledWith({
      where: {
        bookId: "book_1",
        visitorIdHash: expect.any(String),
      },
    });
    expect(json.data.viewerLiked).toBe(false);
    expect(json.data.likeCount).toBe(0);
  });

  it("rejects likes for private share links", async () => {
    mockShareLink({ isPublic: false });

    const { PUT } = await import("@/app/api/share/[uuid]/like/route");
    const response = await PUT(
      new Request(`http://localhost/api/share/${VALID_UUID}/like`, {
        method: "PUT",
        body: JSON.stringify({ visitorId: VISITOR_ID, liked: true }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(mocks.bookLikeUpsert).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "この絵本は非公開に設定されています",
    });
  });

  it("rate-limits likes before touching the share link", async () => {
    mocks.checkShareLikeRateLimit.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 30,
    });

    const { PUT } = await import("@/app/api/share/[uuid]/like/route");
    const response = await PUT(
      new Request(`http://localhost/api/share/${VALID_UUID}/like`, {
        method: "PUT",
        body: JSON.stringify({ visitorId: VISITOR_ID, liked: true }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(mocks.shareLinkFindUnique).not.toHaveBeenCalled();
    expect(mocks.bookLikeUpsert).not.toHaveBeenCalled();
    expect(json.success).toBe(false);
  });

  it("saves an allowed comment after moderation", async () => {
    mockShareLink();
    mocks.moderateShareComment.mockResolvedValue({ allowed: true });
    mocks.bookCommentCreate.mockResolvedValue({
      id: "comment_1",
      displayName: "匿名",
      body: "とても懐かしいです",
      createdAt: new Date("2026-05-16T00:00:00.000Z"),
    });
    mocks.bookCommentCount.mockResolvedValue(1);

    const { POST } = await import("@/app/api/share/[uuid]/comments/route");
    const response = await POST(
      new Request(`http://localhost/api/share/${VALID_UUID}/comments`, {
        method: "POST",
        body: JSON.stringify({
          visitorId: VISITOR_ID,
          displayName: "",
          body: "とても懐かしいです",
        }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.moderateShareComment).toHaveBeenCalledWith(
      "とても懐かしいです",
      "ja",
      undefined,
    );
    expect(mocks.bookCommentCreate).toHaveBeenCalledWith({
      data: {
        bookId: "book_1",
        displayName: "匿名",
        body: "とても懐かしいです",
      },
      select: {
        id: true,
        displayName: true,
        body: true,
        createdAt: true,
      },
    });
    expect(json.data.commentCount).toBe(1);
    expect(json.data.comment.displayName).toBe("匿名");
  });

  it("rate-limits comments before moderation", async () => {
    mocks.checkShareCommentRateLimit.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 45,
    });

    const { POST } = await import("@/app/api/share/[uuid]/comments/route");
    const response = await POST(
      new Request(`http://localhost/api/share/${VALID_UUID}/comments`, {
        method: "POST",
        body: JSON.stringify({
          visitorId: VISITOR_ID,
          displayName: "",
          body: "とても懐かしいです",
        }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("45");
    expect(mocks.shareLinkFindUnique).not.toHaveBeenCalled();
    expect(mocks.moderateShareComment).not.toHaveBeenCalled();
    expect(mocks.bookCommentCreate).not.toHaveBeenCalled();
    expect(json.success).toBe(false);
  });

  it("rejects negative comments before saving", async () => {
    mockShareLink();
    mocks.moderateShareComment.mockResolvedValue({ allowed: false });

    const { POST } = await import("@/app/api/share/[uuid]/comments/route");
    const response = await POST(
      new Request(`http://localhost/api/share/${VALID_UUID}/comments`, {
        method: "POST",
        body: JSON.stringify({
          visitorId: VISITOR_ID,
          body: "ひどい絵本ですね",
        }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.bookCommentCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "あたたかい言葉に直してもう一度送ってください",
    });
  });

  it("moderates the display name together with the body (C-1)", async () => {
    mockShareLink();
    mocks.moderateShareComment.mockResolvedValue({ allowed: true });
    mocks.bookCommentCreate.mockResolvedValue({
      id: "comment_2",
      displayName: "たろう",
      body: "とても懐かしいです",
      createdAt: new Date("2026-05-16T00:00:00.000Z"),
    });
    mocks.bookCommentCount.mockResolvedValue(1);

    const { POST } = await import("@/app/api/share/[uuid]/comments/route");
    const response = await POST(
      new Request(`http://localhost/api/share/${VALID_UUID}/comments`, {
        method: "POST",
        body: JSON.stringify({
          visitorId: VISITOR_ID,
          displayName: "  たろう  ",
          body: "とても懐かしいです",
        }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.moderateShareComment).toHaveBeenCalledTimes(1);
    expect(mocks.moderateShareComment).toHaveBeenCalledWith(
      "とても懐かしいです",
      "ja",
      "たろう",
    );
    expect(mocks.bookCommentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ displayName: "たろう" }),
      }),
    );
  });

  it("rejects a harmless body posted under an abusive display name (C-1)", async () => {
    mockShareLink();
    mocks.moderateShareComment.mockImplementation(
      async (_body: string, _locale?: string, displayName?: string) => ({
        allowed: displayName !== "山田はバカ",
      }),
    );

    const { POST } = await import("@/app/api/share/[uuid]/comments/route");
    const response = await POST(
      new Request(`http://localhost/api/share/${VALID_UUID}/comments`, {
        method: "POST",
        body: JSON.stringify({
          visitorId: VISITOR_ID,
          displayName: "山田はバカ",
          body: "とても懐かしいです",
        }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.bookCommentCreate).not.toHaveBeenCalled();
    // 10b-3: 名前が原因のこともあると伝える。
    expect(json).toEqual({
      success: false,
      error: "コメントかお名前に、公開できない言葉が含まれています。あたたかい言葉に直してもう一度送ってください",
    });
  });

  it("fails closed when moderation fails", async () => {
    mockShareLink();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.moderateShareComment.mockRejectedValue(
      new Error("Gemini unavailable"),
    );

    const { POST } = await import("@/app/api/share/[uuid]/comments/route");
    const response = await POST(
      new Request(`http://localhost/api/share/${VALID_UUID}/comments`, {
        method: "POST",
        body: JSON.stringify({
          visitorId: VISITOR_ID,
          body: "すてきでした",
        }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(503);
    expect(mocks.bookCommentCreate).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      "[commentModeration]",
      expect.any(Error),
    );
    expect(json.success).toBe(false);
  });

  it("rejects expired share links before moderating comments", async () => {
    mockShareLink({ expiresAt: new Date("2020-01-01T00:00:00.000Z") });

    const { POST } = await import("@/app/api/share/[uuid]/comments/route");
    const response = await POST(
      new Request(`http://localhost/api/share/${VALID_UUID}/comments`, {
        method: "POST",
        body: JSON.stringify({
          visitorId: VISITOR_ID,
          body: "すてきでした",
        }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(410);
    expect(mocks.moderateShareComment).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "この共有リンクは期限切れです",
    });
  });

  it("returns the English error when the NEXT_LOCALE=en cookie is set", async () => {
    const { GET } = await import("@/app/api/share/[uuid]/engagement/route");
    const response = await GET(
      new Request(
        "http://localhost/api/share/not-a-uuid/engagement?visitorId=visitor_12345",
        { headers: { cookie: "NEXT_LOCALE=en" } },
      ),
      { params: Promise.resolve({ uuid: "not-a-uuid" }) },
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "Share link not found.",
    });
  });

  it("localizes findPublicShareBook errors via the x-locale header", async () => {
    mockShareLink({ isPublic: false });

    const { PUT } = await import("@/app/api/share/[uuid]/like/route");
    const response = await PUT(
      new Request(`http://localhost/api/share/${VALID_UUID}/like`, {
        method: "PUT",
        headers: { "x-locale": "en" },
        body: JSON.stringify({ visitorId: VISITOR_ID, liked: true }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json).toEqual({
      success: false,
      error: "This book is set to private.",
    });
  });

  it("rejects invalid comment bodies before querying", async () => {
    const { POST } = await import("@/app/api/share/[uuid]/comments/route");
    const response = await POST(
      new Request(`http://localhost/api/share/${VALID_UUID}/comments`, {
        method: "POST",
        body: JSON.stringify({
          visitorId: VISITOR_ID,
          body: "",
        }),
      }),
      { params: Promise.resolve({ uuid: VALID_UUID }) },
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shareLinkFindUnique).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "コメントは160文字以内で入力してください",
    });
  });
});
