import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

describe("ShelfBookGrid", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("links cards to public share URLs instead of direct book URLs", async () => {
    const ShelfBookGrid = (await import("@/components/ShelfBookGrid")).default;
    const markup = renderToStaticMarkup(
      ShelfBookGrid({
        shelfName: "同期会 2026",
        books: [
          {
            id: "book_1",
            title: "思い出の絵本",
            authorName: "山田太郎",
            isLatest: true,
            illustrationStyle: "storybook",
            status: "completed",
            createdAt: "2026-04-10T00:00:00.000Z",
            coverImagePath: null,
            likeCount: 12,
            commentCount: 3,
            publicShareUuid: "share-uuid-1",
          },
        ],
      })
    );

    expect(markup).toContain('href="/share/share-uuid-1"');
    expect(markup).not.toContain('href="/book/book_1"');
    expect(markup).toContain(">12</span>");
    expect(markup).toContain(">3</span>");
  });

  it("does not fall back to direct book URLs when no public share exists", async () => {
    const ShelfBookGrid = (await import("@/components/ShelfBookGrid")).default;
    const markup = renderToStaticMarkup(
      ShelfBookGrid({
        shelfName: "同期会 2026",
        books: [
          {
            id: "book_1",
            title: "思い出の絵本",
            authorName: "山田太郎",
            isLatest: true,
            illustrationStyle: "storybook",
            status: "completed",
            createdAt: "2026-04-10T00:00:00.000Z",
            coverImagePath: null,
            likeCount: 0,
            commentCount: 0,
            publicShareUuid: null,
          },
        ],
      })
    );

    expect(markup).not.toContain('href="/book/book_1"');
    expect(markup).toContain("公開リンクを準備中");
  });
});
