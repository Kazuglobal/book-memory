import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  shelfFindUnique: vi.fn(),
  notFound: vi.fn(),
  shelfJoinFormProps: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shelf: {
      findUnique: mocks.shelfFindUnique,
    },
  },
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
}));

vi.mock("@/components/ShelfJoinForm", () => ({
  default: (props: unknown) => {
    mocks.shelfJoinFormProps(props);
    return React.createElement("div");
  },
}));

// Real shipped catalogs behind the mocked server API (default locale: ja).
vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

describe("/join/[joinToken] page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("renders the shelf join form and opts the participation page out of indexing", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
    });

    const pageModule = await import("@/app/join/[joinToken]/page");
    const markup = renderToStaticMarkup(
      await pageModule.default({
        params: Promise.resolve({ joinToken: "550e8400-e29b-41d4-a716-446655440000" }),
      })
    );

    expect(markup).toContain("この本棚に、");
    expect(markup).toContain("あなたの一冊を");
    expect(mocks.shelfFindUnique).toHaveBeenCalledWith({
      where: { joinToken: "550e8400-e29b-41d4-a716-446655440000" },
      select: {
        id: true,
        name: true,
        groupsJson: true,
        joinToken: true,
        shareUuid: true,
        answerDeadline: true,
      },
    });
    expect(mocks.shelfJoinFormProps).toHaveBeenCalledWith({
      shelfName: "同期会 2026",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      groups: [],
      initialGroup: null,
    });
    expect(pageModule.metadata).toEqual({
      robots: {
        index: false,
        follow: false,
      },
    });
  });

  // Next passes a repeated query key as an array: /join/<token>?group=a&group=b.
  // The page used to call .trim() on it and crash; it now takes the first value.
  it("survives ?group= given twice and preselects the first class", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      groupsJson: JSON.stringify(["3年A組", "3年B組"]),
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
    });

    const pageModule = await import("@/app/join/[joinToken]/page");
    renderToStaticMarkup(
      await pageModule.default({
        params: Promise.resolve({ joinToken: "550e8400-e29b-41d4-a716-446655440000" }),
        searchParams: Promise.resolve({ group: ["3年B組", "3年A組"] }),
      })
    );

    expect(mocks.shelfJoinFormProps).toHaveBeenCalledWith(
      expect.objectContaining({ groups: ["3年A組", "3年B組"], initialGroup: "3年B組" })
    );
  });

  it("links to the public shelf so participants can see everyone's books (F-4+)", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
    });

    const pageModule = await import("@/app/join/[joinToken]/page");
    const markup = renderToStaticMarkup(
      await pageModule.default({
        params: Promise.resolve({ joinToken: "550e8400-e29b-41d4-a716-446655440000" }),
      })
    );

    expect(markup).toContain('href="/shelf/660e8400-e29b-41d4-a716-446655440000"');
    expect(markup).toContain("『同期会 2026』のみんなの本棚をのぞく");
  });

  describe("answer deadline is a guideline (F-5)", () => {
    async function renderWithDeadline(answerDeadline: Date) {
      mocks.shelfFindUnique.mockResolvedValue({
        id: "shelf_1",
        name: "同期会 2026",
        joinToken: "550e8400-e29b-41d4-a716-446655440000",
        shareUuid: "660e8400-e29b-41d4-a716-446655440000",
        answerDeadline,
      });
      const pageModule = await import("@/app/join/[joinToken]/page");
      return renderToStaticMarkup(
        await pageModule.default({
          params: Promise.resolve({ joinToken: "550e8400-e29b-41d4-a716-446655440000" }),
        })
      );
    }

    it("keeps the join form and adds a gentle note after the deadline", async () => {
      const markup = await renderWithDeadline(new Date("2020-01-10T00:00:00.000Z"));

      expect(markup).toContain("今からでも参加できます");
      expect(mocks.shelfJoinFormProps).toHaveBeenCalledTimes(1);
    });

    it("shows no note before the deadline", async () => {
      const markup = await renderWithDeadline(new Date("2999-01-10T00:00:00.000Z"));

      expect(markup).toContain("回答締切");
      expect(markup).not.toContain("今からでも参加できます");
      expect(mocks.shelfJoinFormProps).toHaveBeenCalledTimes(1);
    });
  });
});
