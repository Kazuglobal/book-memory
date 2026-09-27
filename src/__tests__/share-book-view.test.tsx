// @vitest-environment happy-dom
// i18n migration smoke test: ShareBookView (and the ShareOnboarding section it
// renders) resolve their copy from the share namespace in both locales.

import React from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test-utils/intl";

vi.mock("next/navigation", () => ({
  useParams: () => ({ uuid: "test-uuid" }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/BookViewer", () => ({
  default: () => <div data-testid="book-viewer" />,
}));

vi.mock("@/components/ShareEngagementPanel", () => ({
  default: () => <div data-testid="engagement-panel" />,
}));

vi.mock("@/lib/readBooks", () => ({
  markBookAsRead: vi.fn(),
}));

import ShareBookView from "@/components/ShareBookView";

function stubShareFetch(shelf: { shareUuid: string; name: string } | null = null) {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      success: true,
      data: {
        book: {
          id: "book_1",
          title: "なつのぼうけん",
          authorName: "花子",
          pages: [],
        },
        navigation: {
          previous: null,
          next: { uuid: "uuid-next", title: "ふゆのおはなし" },
          position: { current: 1, total: 3 },
        },
        shelf,
      },
    }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("ShareBookView i18n", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("renders the Japanese hero, shelf navigation, and onboarding copy", async () => {
    stubShareFetch();
    renderWithIntl(<ShareBookView />);

    expect(
      await screen.findByText("花子さんのおもいでが、一冊の絵本になりました")
    ).toBeTruthy();
    expect(screen.getByText("本棚の1冊目 / 全3冊")).toBeTruthy();
    expect(screen.getByText("上スワイプで次へ")).toBeTruthy();
    expect(screen.getByText("次の絵本: ふゆのおはなし")).toBeTruthy();
    expect(screen.getByText("おもいでえほんとは")).toBeTruthy();
    expect(screen.getByText("思い出を、話す")).toBeTruthy();
    expect(screen.getByText("3〜5分のインタビューから始まります")).toBeTruthy();
  });

  it("renders English copy in the en locale", async () => {
    stubShareFetch();
    renderWithIntl(<ShareBookView />, { locale: "en" });

    expect(
      await screen.findByText("花子's memories became a picture book")
    ).toBeTruthy();
    expect(screen.getByText("Book 1 of 3 on this shelf")).toBeTruthy();
    expect(screen.getByText("Next book: ふゆのおはなし")).toBeTruthy();
    expect(screen.getByText("What is Omoide Ehon?")).toBeTruthy();
    expect(screen.getByText("Talk about a memory")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText("おもいでえほんとは")).toBeNull();
    });
  });

  it("links back to the shelf the book is displayed on (F-4+)", async () => {
    stubShareFetch({ shareUuid: "660e8400-e29b-41d4-a716-446655440000", name: "3年B組" });
    renderWithIntl(<ShareBookView />);

    const link = await screen.findByText("『3年B組』の本棚でみんなの本を見る →");
    expect(link.getAttribute("href")).toBe("/shelf/660e8400-e29b-41d4-a716-446655440000");
  });

  it("shows no shelf link for a book that is not on a shelf", async () => {
    stubShareFetch(null);
    renderWithIntl(<ShareBookView />);

    await screen.findByText("花子さんのおもいでが、一冊の絵本になりました");
    expect(screen.queryByText(/の本棚でみんなの本を見る/)).toBeNull();
  });
});
