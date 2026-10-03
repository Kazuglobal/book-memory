// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";

function installLocalStorageMock() {
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: vi.fn((key: string) => store.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: vi.fn((key: string) => {
        store.delete(key);
      }),
      clear: vi.fn(() => {
        store.clear();
      }),
    },
  });
}

describe("ShareEngagementPanel", () => {
  afterEach(() => {
    cleanup();
    if (typeof window.localStorage?.clear === "function") {
      window.localStorage.clear();
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("loads engagement, toggles likes, and prepends a new comment", async () => {
    installLocalStorageMock();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/like")) {
        return {
          json: async () => ({
            success: true,
            data: { likeCount: 3, viewerLiked: true },
          }),
        };
      }

      if (url.includes("/comments")) {
        return {
          json: async () => ({
            success: true,
            data: {
              commentCount: 2,
              comment: {
                id: "comment_2",
                displayName: "佐藤",
                body: "また読み返したいです",
                createdAt: "2026-05-16T00:00:00.000Z",
              },
            },
          }),
        };
      }

      return {
        json: async () => ({
          success: true,
          data: {
            likeCount: 2,
            commentCount: 1,
            viewerLiked: false,
            comments: [
              {
                id: "comment_1",
                displayName: "山田",
                body: "すてきな絵本でした",
                createdAt: "2026-05-15T00:00:00.000Z",
              },
            ],
          },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const ShareEngagementPanel = (await import("@/components/ShareEngagementPanel"))
      .default;
    renderWithIntl(React.createElement(ShareEngagementPanel, { shareUuid: "share_1" }));

    await screen.findByTitle("コメント");

    fireEvent.click(screen.getByTitle("いいね"));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/share/share_1/like",
        expect.objectContaining({
          method: "PUT",
        })
      );
    });

    fireEvent.click(screen.getByTitle("コメント"));
    expect(await screen.findByText("すてきな絵本でした")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("匿名"), {
      target: { value: "佐藤" },
    });
    fireEvent.change(screen.getByPlaceholderText("絵本への感想を書く"), {
      target: { value: "また読み返したいです" },
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    expect(await screen.findByText("また読み返したいです")).toBeTruthy();
    expect(screen.getByText("コメントを追加しました")).toBeTruthy();
  });

  it("shows the moderation rejection message returned by the API", async () => {
    installLocalStorageMock();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/comments")) {
        return {
          json: async () => ({
            success: false,
            error: "あたたかい言葉に直してもう一度送ってください",
          }),
        };
      }

      return {
        json: async () => ({
          success: true,
          data: {
            likeCount: 0,
            commentCount: 0,
            viewerLiked: false,
            comments: [],
          },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const ShareEngagementPanel = (await import("@/components/ShareEngagementPanel"))
      .default;
    renderWithIntl(React.createElement(ShareEngagementPanel, { shareUuid: "share_1" }));

    await screen.findByTitle("コメント");
    fireEvent.click(screen.getByTitle("コメント"));
    await screen.findByText("まだコメントはありません");
    fireEvent.change(screen.getByPlaceholderText("絵本への感想を書く"), {
      target: { value: "ひどい絵本ですね" },
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    expect(
      await screen.findByText("あたたかい言葉に直してもう一度送ってください")
    ).toBeTruthy();
  });

  it("clamps a restored display name to the comment API limit", async () => {
    installLocalStorageMock();
    const storedName = "あ".repeat(40);
    window.localStorage.setItem("ehon_display_name", storedName);

    const fetchMock = vi.fn(async () => ({
      json: async () => ({
        success: true,
        data: {
          likeCount: 0,
          commentCount: 0,
          viewerLiked: false,
          comments: [],
        },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const ShareEngagementPanel = (await import("@/components/ShareEngagementPanel"))
      .default;
    renderWithIntl(React.createElement(ShareEngagementPanel, { shareUuid: "share_1" }));

    const input = await screen.findByPlaceholderText("匿名");
    await waitFor(() => {
      expect((input as HTMLInputElement).value).toBe("あ".repeat(24));
    });
  });

  it("shows delete buttons only to moderators and removes the deleted comment", async () => {
    installLocalStorageMock();
    const engagement = (canModerate: boolean) => ({
      success: true,
      data: {
        likeCount: 0,
        commentCount: 1,
        viewerLiked: false,
        canModerate,
        comments: [
          {
            id: "comment_1",
            displayName: "山田",
            body: "ひどいコメント",
            createdAt: "2026-05-15T00:00:00.000Z",
          },
        ],
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return {
          json: async () => ({
            success: true,
            data: { deletedId: "comment_1", commentCount: 0 },
          }),
        };
      }
      void input;
      return { json: async () => engagement(true) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const ShareEngagementPanel = (await import("@/components/ShareEngagementPanel"))
      .default;
    renderWithIntl(React.createElement(ShareEngagementPanel, { shareUuid: "share_1" }));

    fireEvent.click(await screen.findByTitle("コメント"));
    fireEvent.click(
      await screen.findByRole("button", { name: "山田さんのコメントを削除" })
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/share/share_1/comments/comment_1",
      expect.objectContaining({ method: "DELETE" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/share/share_1/comments/comment_1",
      expect.objectContaining({ method: "DELETE" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "山田さんのコメントを削除" }));
    fireEvent.click(screen.getByRole("button", { name: "削除" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/share/share_1/comments/comment_1",
        expect.objectContaining({ method: "DELETE" })
      );
    });
    expect(await screen.findByText("コメントを削除しました")).toBeTruthy();
    expect(screen.queryByText("ひどいコメント")).toBeNull();
  });

  it("hides delete buttons from ordinary visitors", async () => {
    installLocalStorageMock();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        json: async () => ({
          success: true,
          data: {
            likeCount: 0,
            commentCount: 1,
            viewerLiked: false,
            canModerate: false,
            comments: [
              {
                id: "comment_1",
                displayName: "山田",
                body: "すてきな絵本でした",
                createdAt: "2026-05-15T00:00:00.000Z",
              },
            ],
          },
        }),
      }))
    );

    const ShareEngagementPanel = (await import("@/components/ShareEngagementPanel"))
      .default;
    renderWithIntl(React.createElement(ShareEngagementPanel, { shareUuid: "share_1" }));

    fireEvent.click(await screen.findByTitle("コメント"));
    expect(await screen.findByText("すてきな絵本でした")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /コメントを削除/ })).toBeNull();
  });

  it("opens comments as a dialog and closes it with Escape", async () => {
    installLocalStorageMock();
    vi.stubGlobal("fetch", vi.fn(async () => ({
      json: async () => ({
        success: true,
        data: {
          likeCount: 0,
          commentCount: 0,
          viewerLiked: false,
          comments: [],
        },
      }),
    })));

    const ShareEngagementPanel = (await import("@/components/ShareEngagementPanel"))
      .default;
    renderWithIntl(React.createElement(ShareEngagementPanel, { shareUuid: "share_1" }));

    fireEvent.click(await screen.findByTitle("コメント"));
    expect(screen.getByRole("dialog", { name: "コメント" }).getAttribute("aria-modal")).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "コメント" })).toBeNull();
  });

  it("requires in-page confirmation before reporting", async () => {
    installLocalStorageMock();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => ({
      json: async () => init?.method === "POST"
        ? { success: true, data: { message: "ご報告ありがとうございます。" } }
        : { success: true, data: { likeCount: 0, commentCount: 0, viewerLiked: false, comments: [] } },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const ShareEngagementPanel = (await import("@/components/ShareEngagementPanel")).default;
    renderWithIntl(React.createElement(ShareEngagementPanel, { shareUuid: "share_1" }));
    fireEvent.click(await screen.findByTitle("通報"));
    expect(screen.getByText("この絵本の内容を運営に通報しますか？")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(fetchMock).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ method: "POST" }));
    fireEvent.click(screen.getByTitle("通報"));
    fireEvent.click(screen.getByRole("group", { name: "通報" }).querySelector("button") as HTMLButtonElement);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/share/share_1/report", expect.objectContaining({ method: "POST" }),
    ));
  });
});
