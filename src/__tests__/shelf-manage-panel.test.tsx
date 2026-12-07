// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import ShelfManagePanel from "@/components/ShelfManagePanel";

const fetchMock = vi.hoisted(() => vi.fn());
vi.stubGlobal("fetch", fetchMock);

const routerMocks = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerMocks.refresh }),
}));

const DEFAULT_PROPS = {
  shelfId: "clxshelfidvalidabcde1234",
  initialName: "同期会 2026",
  initialEventDate: "2026-08-15",
  initialAnswerDeadline: "2026-08-10",
  initialDescription: "当日までに読んでおいてね",
  initialJoinToken: "550e8400-e29b-41d4-a716-446655440000",
};

function openPanel() {
  renderWithIntl(React.createElement(ShelfManagePanel, DEFAULT_PROPS));
  fireEvent.click(screen.getByRole("button", { name: "本棚を管理する" }));
}

describe("ShelfManagePanel", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the toggle button and is collapsed initially", () => {
    renderWithIntl(React.createElement(ShelfManagePanel, DEFAULT_PROPS));
    expect(screen.getByRole("button", { name: "本棚を管理する" })).toBeTruthy();
    expect(screen.queryByLabelText("本棚名")).toBeNull();
  });

  it("renders English copy when the locale is en", () => {
    renderWithIntl(React.createElement(ShelfManagePanel, DEFAULT_PROPS), { locale: "en" });

    fireEvent.click(screen.getByRole("button", { name: "Manage shelf" }));

    expect(screen.getByLabelText("Shelf name")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Renew invite link" })).toBeTruthy();
  });

  it("shows initial values in the form after opening", () => {
    openPanel();

    expect((screen.getByLabelText("本棚名") as HTMLInputElement).value).toBe("同期会 2026");
    expect((screen.getByLabelText("開催日(任意)") as HTMLInputElement).value).toBe("2026-08-15");
    expect((screen.getByLabelText("幹事からのメッセージ(任意)") as HTMLTextAreaElement).value).toBe(
      "当日までに読んでおいてね"
    );
  });

  it("sends PATCH with updated name, eventDate, and description", async () => {
    fetchMock.mockResolvedValue({
      json: vi.fn().mockResolvedValue({
        success: true,
        data: {
          shelf: {
            id: DEFAULT_PROPS.shelfId,
            name: "新しい名前",
            eventDate: "2026-09-01T00:00:00.000Z",
            description: "更新メッセージ",
            joinToken: DEFAULT_PROPS.initialJoinToken,
            shareUuid: "660e8400-e29b-41d4-a716-446655440000",
          },
        },
      }),
    });

    openPanel();

    fireEvent.change(screen.getByLabelText("本棚名"), { target: { value: "新しい名前" } });
    fireEvent.change(screen.getByLabelText("開催日(任意)"), { target: { value: "2026-09-01" } });
    fireEvent.change(screen.getByLabelText("幹事からのメッセージ(任意)"), {
      target: { value: "更新メッセージ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "変更を保存する" }));

    await waitFor(() => {
      expect(screen.getByText("保存しました")).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/shelves/${DEFAULT_PROPS.shelfId}`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          name: "新しい名前",
          eventDate: "2026-09-01",
          answerDeadline: "2026-08-10",
          description: "更新メッセージ",
          groups: [],
        }),
      })
    );
  });

  it("sends rotateJoinToken: true and updates the displayed join URL", async () => {
    const newToken = "770e8400-e29b-41d4-a716-446655440000";
    fetchMock.mockResolvedValue({
      json: vi.fn().mockResolvedValue({
        success: true,
        data: {
          shelf: {
            id: DEFAULT_PROPS.shelfId,
            name: DEFAULT_PROPS.initialName,
            joinToken: newToken,
            shareUuid: "660e8400-e29b-41d4-a716-446655440000",
          },
        },
      }),
    });

    openPanel();

    fireEvent.click(screen.getByRole("button", { name: "参加URLを更新する" }));
    fireEvent.click(screen.getByRole("button", { name: "更新する" }));

    await waitFor(() => {
      expect(screen.getByText("参加URLを更新しました")).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/shelves/${DEFAULT_PROPS.shelfId}`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ rotateJoinToken: true }),
      })
    );

    const urlInput = screen.getByLabelText("現在の参加URL") as HTMLInputElement;
    expect(urlInput.value).toContain(newToken);
    // UX-09: the page's own join buttons and reminder text are server-rendered;
    // without a refresh they kept handing out the now-dead token.
    expect(routerMocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("shows an error message when the save API fails", async () => {
    fetchMock.mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: false, error: "保存に失敗しました" }),
    });

    openPanel();

    fireEvent.click(screen.getByRole("button", { name: "変更を保存する" }));

    await waitFor(() => {
      expect(screen.getByText("保存に失敗しました")).toBeTruthy();
    });
  });

  it("shows a validation error when the name is empty", async () => {
    openPanel();

    fireEvent.change(screen.getByLabelText("本棚名"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "変更を保存する" }));

    await waitFor(() => {
      expect(screen.getByText("本棚名は必須です")).toBeTruthy();
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows an error when rotation API fails", async () => {
    fetchMock.mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: false, error: "参加URLの更新に失敗しました" }),
    });

    openPanel();

    fireEvent.click(screen.getByRole("button", { name: "参加URLを更新する" }));
    fireEvent.click(screen.getByRole("button", { name: "更新する" }));

    await waitFor(() => {
      expect(screen.getByText("参加URLの更新に失敗しました")).toBeTruthy();
    });
  });

  it("cancels rotation and hides confirmation UI", () => {
    openPanel();

    fireEvent.click(screen.getByRole("button", { name: "参加URLを更新する" }));
    expect(screen.getByText(/本当に参加URLを更新しますか/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByText(/本当に参加URLを更新しますか/)).toBeNull();
  });
});
