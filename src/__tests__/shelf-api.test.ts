import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  canModerateBookComments: vi.fn(),
  shelfCreate: vi.fn(),
  shelfFindUnique: vi.fn(),
  shareLinkFindUnique: vi.fn(),
  shelfBookFindMany: vi.fn(),
}));

vi.mock("@/lib/shareCommentModeration", () => ({
  canModerateBookComments: mocks.canModerateBookComments,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shelf: {
      create: mocks.shelfCreate,
      findUnique: mocks.shelfFindUnique,
    },
    shelfBook: {
      findMany: mocks.shelfBookFindMany,
    },
    shareLink: {
      findUnique: mocks.shareLinkFindUnique,
    },
  },
}));

describe("shelf APIs", () => {
  afterEach(async () => {
    vi.clearAllMocks();
    const { resetRateLimitStateForTests } = await import("@/lib/rateLimit");
    resetRateLimitStateForTests();
    vi.resetModules();
  });

  it("creates a shelf and returns join/share URLs", async () => {
    mocks.shelfCreate.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: null,
      description: null,
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
    });

    const { POST } = await import("@/app/api/shelves/route");
    const response = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({ name: "同期会 2026" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfCreate).toHaveBeenCalledWith({
      data: { name: "同期会 2026", ownerTokenSalt: expect.any(String) },
    });
    expect(response.headers.get("set-cookie")).toContain("ehon_shelf_owner_shelf_1=");
    expect(json).toEqual({
      success: true,
      data: {
        shelf: {
          id: "shelf_1",
          name: "同期会 2026",
          eventDate: null,
          answerDeadline: null,
          description: null,
          groups: [],
          joinToken: "550e8400-e29b-41d4-a716-446655440000",
          shareUuid: "660e8400-e29b-41d4-a716-446655440000",
          createdAt: "2026-04-10T00:00:00.000Z",
        },
      },
    });
  });

  it("creates a shelf with an answer deadline", async () => {
    mocks.shelfCreate.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: new Date("2026-08-15T00:00:00.000Z"),
      answerDeadline: new Date("2026-08-10T00:00:00.000Z"),
      description: null,
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
    });

    const { POST } = await import("@/app/api/shelves/route");
    const response = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({
          name: "同期会 2026",
          eventDate: "2026-08-15",
          answerDeadline: "2026-08-10",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfCreate).toHaveBeenCalledWith({
      data: {
        name: "同期会 2026",
        ownerTokenSalt: expect.any(String),
        eventDate: new Date("2026-08-15T00:00:00.000Z"),
        answerDeadline: new Date("2026-08-10T00:00:00.000Z"),
      },
    });
    expect(json.data.shelf.answerDeadline).toBe("2026-08-10T00:00:00.000Z");
  });

  it("rejects an invalid answer deadline before creating records", async () => {
    const { POST } = await import("@/app/api/shelves/route");
    const response = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({ name: "同期会 2026", answerDeadline: "8月10日" }),
      })
    );

    expect(response.status).toBe(400);
    expect(mocks.shelfCreate).not.toHaveBeenCalled();
  });

  it("creates a shelf with an event date and organizer message", async () => {
    mocks.shelfCreate.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: new Date("2026-08-15T00:00:00.000Z"),
      description: "8月15日にホテルで開催します。事前にみんなの絵本を読んでおいてね",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
    });

    const { POST } = await import("@/app/api/shelves/route");
    const response = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({
          name: "同期会 2026",
          eventDate: "2026-08-15",
          description: "8月15日にホテルで開催します。事前にみんなの絵本を読んでおいてね",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfCreate).toHaveBeenCalledWith({
      data: {
        name: "同期会 2026",
        ownerTokenSalt: expect.any(String),
        eventDate: new Date("2026-08-15T00:00:00.000Z"),
        description: "8月15日にホテルで開催します。事前にみんなの絵本を読んでおいてね",
      },
    });
    expect(json.data.shelf.eventDate).toBe("2026-08-15T00:00:00.000Z");
    expect(json.data.shelf.description).toBe(
      "8月15日にホテルで開催します。事前にみんなの絵本を読んでおいてね"
    );
  });

  it("rejects an invalid event date before creating records", async () => {
    const { POST } = await import("@/app/api/shelves/route");
    const response = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({ name: "同期会 2026", eventDate: "2026-02-31" }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shelfCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "開催日の形式が正しくありません",
    });
  });

  it("rejects an oversized organizer message before creating records", async () => {
    const { POST } = await import("@/app/api/shelves/route");
    const response = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({ name: "同期会 2026", description: "あ".repeat(501) }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shelfCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "メッセージは500文字以内で入力してください",
    });
  });

  it("rejects an empty shelf name", async () => {
    const { POST } = await import("@/app/api/shelves/route");
    const response = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({ name: "   " }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shelfCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "本棚名を入力してください",
    });
  });

  it("returns the English error message when the request carries an en locale", async () => {
    const { POST } = await import("@/app/api/shelves/route");

    const cookieResponse = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        headers: { cookie: "NEXT_LOCALE=en" },
        body: JSON.stringify({ name: "   " }),
      })
    );
    const cookieJson = await cookieResponse.json();

    expect(cookieResponse.status).toBe(400);
    expect(mocks.shelfCreate).not.toHaveBeenCalled();
    expect(cookieJson).toEqual({
      success: false,
      error: "Please enter a shelf name.",
    });

    const headerResponse = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        headers: { "x-locale": "en" },
        body: JSON.stringify({ name: "同".repeat(81) }),
      })
    );
    const headerJson = await headerResponse.json();

    expect(headerResponse.status).toBe(400);
    expect(headerJson).toEqual({
      success: false,
      error: "The shelf name must be 80 characters or fewer.",
    });
  });

  it("rejects oversized shelf names before creating records", async () => {
    const { POST } = await import("@/app/api/shelves/route");
    const response = await POST(
      new Request("http://localhost/api/shelves", {
        method: "POST",
        body: JSON.stringify({ name: "同".repeat(81) }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shelfCreate).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "本棚名は80文字以内で入力してください",
    });
  });

  it("rate limits repeated shelf creation from the same client", async () => {
    mocks.shelfCreate.mockImplementation(async () => ({
      id: crypto.randomUUID(),
      name: "同期会 2026",
      joinToken: crypto.randomUUID(),
      shareUuid: crypto.randomUUID(),
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
    }));

    const { POST } = await import("@/app/api/shelves/route");
    const makeRequest = () =>
      POST(
        new Request("http://localhost/api/shelves", {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.50" },
          body: JSON.stringify({ name: "同期会 2026" }),
        })
      );

    expect((await makeRequest()).status).toBe(200);
    expect((await makeRequest()).status).toBe(200);
    expect((await makeRequest()).status).toBe(200);

    const blocked = await makeRequest();
    const json = await blocked.json();

    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect(json).toEqual({
      success: false,
      error: "本棚を作成しすぎています。少し待ってから再度お試しください",
    });
  });

  it("resolves a valid join token to shelf metadata", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
    });

    const { GET } = await import("@/app/api/shelves/join/[joinToken]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ joinToken: "550e8400-e29b-41d4-a716-446655440000" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: {
        shelf: {
          id: "shelf_1",
          name: "同期会 2026",
          groups: [],
          joinToken: "550e8400-e29b-41d4-a716-446655440000",
        },
      },
    });
  });

  it("rejects an invalid join token before querying the database", async () => {
    const { GET } = await import("@/app/api/shelves/join/[joinToken]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ joinToken: "invalid-token" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(mocks.shelfFindUnique).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "本棚が見つかりません",
    });
  });

  it("accepts a shelf join CTA engagement event and logs it without PII", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: "shelf_1" });
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const { POST } = await import("@/app/api/shelves/engagement/route");
    const response = await POST(
      new Request("http://localhost/api/shelves/engagement", {
        method: "POST",
        body: JSON.stringify({
          eventType: "join_cta_click",
          shareUuid: "660e8400-e29b-41d4-a716-446655440000",
          location: "shelf_header",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfFindUnique).toHaveBeenCalledWith({
      where: { shareUuid: "660e8400-e29b-41d4-a716-446655440000" },
      select: { id: true },
    });
    expect(infoSpy).toHaveBeenCalledWith(
      "[shelf.engagement]",
      expect.objectContaining({
        eventType: "join_cta_click",
        shelfId: "shelf_1",
        location: "shelf_header",
      })
    );
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain("山田");
    expect(json).toEqual({
      success: true,
      data: { eventType: "join_cta_click" },
    });

    infoSpy.mockRestore();
  });

  it("accepts an interview-started engagement event from a join token", async () => {
    mocks.shelfFindUnique.mockResolvedValue({ id: "shelf_1" });
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const { POST } = await import("@/app/api/shelves/engagement/route");
    const response = await POST(
      new Request("http://localhost/api/shelves/engagement", {
        method: "POST",
        body: JSON.stringify({
          eventType: "interview_started",
          joinToken: "550e8400-e29b-41d4-a716-446655440000",
          location: "join_form",
          source: "shelf",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.shelfFindUnique).toHaveBeenCalledWith({
      where: { joinToken: "550e8400-e29b-41d4-a716-446655440000" },
      select: { id: true },
    });
    expect(infoSpy).toHaveBeenCalledWith(
      "[shelf.engagement]",
      expect.objectContaining({
        eventType: "interview_started",
        shelfId: "shelf_1",
        location: "join_form",
        source: "shelf",
      })
    );

    infoSpy.mockRestore();
  });

  it("rejects invalid shelf engagement events before querying", async () => {
    const { POST } = await import("@/app/api/shelves/engagement/route");
    const response = await POST(
      new Request("http://localhost/api/shelves/engagement", {
        method: "POST",
        body: JSON.stringify({
          eventType: "checkout_completed",
          shareUuid: "660e8400-e29b-41d4-a716-446655440000",
        }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(mocks.shelfFindUnique).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "イベント種別が不正です",
    });
  });

  it("returns only latest completed and partial books for a public shelf", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: new Date("2026-08-15T00:00:00.000Z"),
      description: "事前にみんなの絵本を読んでおいてね",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
      books: [
        {
          book: {
            id: "book_completed",
            title: "完成版",
            authorName: "山田太郎",
            isLatest: true,
            illustrationStyle: "watercolor",
            status: "completed",
            createdAt: new Date("2026-04-10T01:00:00.000Z"),
            pages: [
              {
                id: "page_1",
                imagePath: "/legacy/books/book_completed/page-00.png",
                imageStorageKey: "books/book_completed/pages/page_1.png",
                imageStatus: "completed",
              },
            ],
            shareLinks: [{ uuid: "770e8400-e29b-41d4-a716-446655440000" }],
            _count: { likes: 3, comments: 2 },
          },
        },
        {
          book: {
            id: "book_partial",
            title: "一部失敗版",
            authorName: "佐藤花子",
            isLatest: true,
            illustrationStyle: "storybook",
            status: "partial",
            createdAt: new Date("2026-04-10T02:00:00.000Z"),
            pages: [],
            shareLinks: [{ uuid: "880e8400-e29b-41d4-a716-446655440000" }],
            _count: { likes: 0, comments: 1 },
          },
        },
      ],
    });

    const { GET } = await import("@/app/api/share/shelf/[uuid]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ uuid: "660e8400-e29b-41d4-a716-446655440000" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfFindUnique).toHaveBeenCalledWith({
      where: { shareUuid: "660e8400-e29b-41d4-a716-446655440000" },
      include: {
        books: {
          where: {
            book: {
              isLatest: true,
              status: { in: ["completed", "partial"] },
              shareLinks: {
                some: {
                  isPublic: true,
                  expiresAt: { gt: expect.any(Date) },
                },
              },
            },
          },
          orderBy: { createdAt: "asc" },
          include: {
            book: {
              include: {
                pages: {
                  where: { imageStatus: "completed", imageStorageKey: { not: null } },
                  orderBy: { pageIndex: "asc" },
                  select: { id: true, imageStorageKey: true, imageStatus: true },
                },
                interview: {
                  select: { groupName: true },
                },
                shareLinks: {
                  where: {
                    isPublic: true,
                    expiresAt: { gt: expect.any(Date) },
                  },
                  orderBy: { createdAt: "desc" },
                  take: 1,
                  select: { uuid: true },
                },
                _count: {
                  select: {
                    likes: true,
                    comments: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    expect(json).toEqual({
      success: true,
      data: {
        shelf: {
          id: "shelf_1",
          name: "同期会 2026",
          eventDate: "2026-08-15T00:00:00.000Z",
          description: "事前にみんなの絵本を読んでおいてね",
          groups: [],
          joinToken: undefined,
          shareUuid: "660e8400-e29b-41d4-a716-446655440000",
          createdAt: "2026-04-10T00:00:00.000Z",
          books: [
            {
              id: "book_completed",
              title: "完成版",
              authorName: "山田太郎",
              groupName: null,
              isLatest: true,
              illustrationStyle: "watercolor",
              status: "completed",
              createdAt: "2026-04-10T01:00:00.000Z",
              coverImagePath: "/api/books/book_completed/cover",
              likeCount: 3,
              commentCount: 2,
              publicShareUuid: "770e8400-e29b-41d4-a716-446655440000",
            },
            {
              id: "book_partial",
              title: "一部失敗版",
              authorName: "佐藤花子",
              groupName: null,
              isLatest: true,
              illustrationStyle: "storybook",
              status: "partial",
              createdAt: "2026-04-10T02:00:00.000Z",
              coverImagePath: null,
              likeCount: 0,
              commentCount: 1,
              publicShareUuid: "880e8400-e29b-41d4-a716-446655440000",
            },
          ],
        },
      },
    });
  });

  it("rejects invalid public shelf UUIDs", async () => {
    const { GET } = await import("@/app/api/share/shelf/[uuid]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ uuid: "shelf" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(mocks.shelfFindUnique).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "本棚が見つかりません",
    });
  });

  // 監査A-1: 公開本棚ビューにも share:view のレート制限が効くこと
  it("rate limits public shelf reads with 429 + Retry-After", async () => {
    mocks.shelfFindUnique.mockResolvedValue(null);

    const { GET } = await import("@/app/api/share/shelf/[uuid]/route");
    const uuid = "660e8400-e29b-41d4-a716-446655440000";
    const makeRequest = () =>
      GET(
        new Request("http://localhost/api/share/shelf/" + uuid, {
          headers: { "x-forwarded-for": "203.0.113.51" },
        }),
        { params: Promise.resolve({ uuid }) }
      );

    // SHARE_VIEW_LIMIT (300) までは通過(存在しない棚なので404)、超過で429
    for (let i = 0; i < 300; i += 1) {
      expect((await makeRequest()).status).toBe(404);
    }

    const blocked = await makeRequest();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect(mocks.shelfFindUnique).toHaveBeenCalledTimes(300);
  });

  it("rejects invalid individual share UUIDs before querying", async () => {
    const { GET } = await import("@/app/api/share/[uuid]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ uuid: "shelf" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(mocks.shareLinkFindUnique).not.toHaveBeenCalled();
    expect(json).toEqual({
      success: false,
      error: "共有リンクが見つかりません",
    });
  });

  it("omits narration from the public individual share response", async () => {
    mocks.shareLinkFindUnique.mockResolvedValue({
      uuid: "660e8400-e29b-41d4-a716-446655440000",
      isPublic: true,
      expiresAt: new Date("2099-05-10T00:00:00.000Z"),
      book: {
        id: "book_completed",
        title: "公開絵本",
        authorName: "山田太郎",
        isLatest: true,
        illustrationStyle: "watercolor",
        status: "completed",
        createdAt: new Date("2026-04-10T01:00:00.000Z"),
        pages: [
          {
            id: "page_1",
            pageIndex: 0,
            text: "本文",
            narration: "旧フィールド",
            imagePath: "/legacy/books/book_completed/page-00.png",
            imageStorageKey: "books/book_completed/pages/page_1.png",
            imageStatus: "completed",
          },
        ],
      },
    });

    const { GET } = await import("@/app/api/share/[uuid]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ uuid: "660e8400-e29b-41d4-a716-446655440000" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: {
        book: {
          id: "book_completed",
          title: "公開絵本",
          authorName: "山田太郎",
          isLatest: true,
          illustrationStyle: "watercolor",
          status: "completed",
          createdAt: "2026-04-10T01:00:00.000Z",
          pages: [
            {
              id: "page_1",
              pageIndex: 0,
              text: "本文",
              imagePath: "/api/books/book_completed/pages/page_1/image",
              imageStatus: "completed",
              imageUploaded: false,
            },
          ],
          // 専用表紙の無い本は、棚・/book と同じく1ページ目の絵が表紙。
          coverImagePath: "/api/books/book_completed/cover",
        },
        navigation: null,
        shelf: null,
      },
    });
    expect(json.data.book.pages[0]).not.toHaveProperty("narration");
  });

  // 共有ページだけ表紙が1ページ目の絵になり、/book・本棚と別の絵に見えていた。
  it("returns the dedicated cover so the shared page shows the same cover as the shelf", async () => {
    mocks.shareLinkFindUnique.mockResolvedValue({
      uuid: "660e8400-e29b-41d4-a716-446655440000",
      isPublic: true,
      expiresAt: new Date("2099-05-10T00:00:00.000Z"),
      book: {
        id: "book_completed",
        title: "公開絵本",
        authorName: "山田太郎",
        isLatest: true,
        illustrationStyle: "watercolor",
        status: "completed",
        createdAt: new Date("2026-04-10T01:00:00.000Z"),
        coverStorageKey: "books/book_completed/cover.png",
        pages: [
          {
            id: "page_1",
            pageIndex: 0,
            text: "本文",
            imagePath: null,
            imageStorageKey: "books/book_completed/pages/page_1.png",
            imageStatus: "completed",
          },
        ],
      },
    });

    const { GET } = await import("@/app/api/share/[uuid]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ uuid: "660e8400-e29b-41d4-a716-446655440000" }),
    });
    const json = await response.json();

    expect(json.data.book.coverImagePath).toBe("/api/books/book_completed/cover");
    expect(json.data.book).not.toHaveProperty("coverStorageKey");
  });

  it("returns previous and next share links for books on the same shelf", async () => {
    mocks.shareLinkFindUnique.mockResolvedValue({
      uuid: "770e8400-e29b-41d4-a716-446655440000",
      isPublic: true,
      expiresAt: new Date("2099-05-10T00:00:00.000Z"),
      book: {
        id: "book_current",
        title: "現在の絵本",
        authorName: "山田太郎",
        isLatest: true,
        illustrationStyle: "watercolor",
        status: "completed",
        createdAt: new Date("2026-04-10T01:00:00.000Z"),
        shelfBooks: [
          {
            shelfId: "shelf_1",
            shelf: {
              shareUuid: "990e8400-e29b-41d4-a716-446655440000",
              name: "3年B組 同窓会",
            },
          },
        ],
        pages: [],
      },
    });
    mocks.shelfBookFindMany.mockResolvedValue([
      {
        book: {
          id: "book_previous",
          title: "前の絵本",
          shareLinks: [{ uuid: "660e8400-e29b-41d4-a716-446655440000" }],
        },
      },
      {
        book: {
          id: "book_current",
          title: "現在の絵本",
          shareLinks: [{ uuid: "770e8400-e29b-41d4-a716-446655440000" }],
        },
      },
      {
        book: {
          id: "book_next",
          title: "次の絵本",
          shareLinks: [{ uuid: "880e8400-e29b-41d4-a716-446655440000" }],
        },
      },
    ]);

    const { GET } = await import("@/app/api/share/[uuid]/route");
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ uuid: "770e8400-e29b-41d4-a716-446655440000" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.shelfBookFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ shelfId: "shelf_1" }),
      })
    );
    expect(json.data.navigation).toEqual({
      previous: {
        uuid: "660e8400-e29b-41d4-a716-446655440000",
        bookId: "book_previous",
        title: "前の絵本",
      },
      next: {
        uuid: "880e8400-e29b-41d4-a716-446655440000",
        bookId: "book_next",
        title: "次の絵本",
      },
      position: { current: 2, total: 3 },
    });
    // 10b-1: 匿名の閲覧者には棚 URL（＝参加リンクへの入口）を返さない。
    expect(json.data.shelf).toBeNull();
  });

  it("returns the shelf link only to the book owner or shelf organizer, and only for the latest book (10b)", async () => {
    const shelfBooks = [
      {
        shelfId: "shelf_1",
        shelf: { shareUuid: "990e8400-e29b-41d4-a716-446655440000", name: "3年B組 同窓会" },
      },
    ];
    const book = {
      id: "book_current",
      title: "現在の絵本",
      authorName: "山田太郎",
      isLatest: true,
      illustrationStyle: "watercolor",
      status: "completed",
      createdAt: new Date("2026-04-10T01:00:00.000Z"),
      shelfBooks,
      pages: [],
    };
    mocks.shelfBookFindMany.mockResolvedValue([]);
    mocks.canModerateBookComments.mockResolvedValue(true);
    const { GET } = await import("@/app/api/share/[uuid]/route");
    const call = async (bookOverride: Record<string, unknown>) => {
      mocks.shareLinkFindUnique.mockResolvedValue({
        uuid: "770e8400-e29b-41d4-a716-446655440000",
        isPublic: true,
        expiresAt: new Date("2099-05-10T00:00:00.000Z"),
        book: { ...book, ...bookOverride },
      });
      const response = await GET(new Request("http://localhost"), {
        params: Promise.resolve({ uuid: "770e8400-e29b-41d4-a716-446655440000" }),
      });
      return (await response.json()).data.shelf;
    };

    expect(await call({})).toEqual({
      shareUuid: "990e8400-e29b-41d4-a716-446655440000",
      name: "3年B組 同窓会",
    });
    expect(await call({ isLatest: false })).toBeNull();
    expect(await call({ shelfBooks: [] })).toBeNull();
  });
});
