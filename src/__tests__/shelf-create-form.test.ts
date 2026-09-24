// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import ShelfCreateForm from "@/components/ShelfCreateForm";

vi.mock("qrcode", () => ({
  toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,qr-code"),
}));

describe("ShelfCreateForm", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mockShelfCreation() {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: {
            shelf: {
              id: "shelf_1",
              name: "同期会 2026",
              eventDate: "2026-08-08T00:00:00.000Z",
              answerDeadline: "2026-08-01T00:00:00.000Z",
              description: null,
              joinToken: "550e8400-e29b-41d4-a716-446655440000",
              shareUuid: "660e8400-e29b-41d4-a716-446655440000",
              createdAt: "2026-04-10T00:00:00.000Z",
            },
          },
        }),
      }),
    );
  }

  function mockShelfCreationFailure() {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: false,
          error: "本棚を作成できませんでした。時間をおいて再度お試しください。",
        }),
      }),
    );
  }

  async function createShelf() {
    renderWithIntl(React.createElement(ShelfCreateForm));

    fireEvent.change(screen.getByLabelText("本棚名"), {
      target: { value: "同期会 2026" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));
    fireEvent.click(screen.getByRole("button", { name: "無料で本棚をつくる" }));

    await screen.findByText("本棚ができました");
  }

  function mockExecCommand(result: boolean) {
    const execCommand = vi.fn().mockReturnValue(result);
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: execCommand,
    });
    return execCommand;
  }

  it("shows AI data-use disclosure before creating a shelf", () => {
    renderWithIntl(React.createElement(ShelfCreateForm));

    expect(screen.getByText(/外部AIサービス/)).toBeTruthy();
    expect(screen.getByText(/機微情報は入力しないでください/)).toBeTruthy();
  });

  it("keeps optional fields behind a clear disclosure", () => {
    renderWithIntl(React.createElement(ShelfCreateForm));

    const disclosure = screen.getByText("日程やメッセージを追加");
    const details = disclosure.closest("details");
    const summary = disclosure.closest("summary");
    expect(details?.hasAttribute("open")).toBe(false);

    fireEvent.click(summary!);

    expect(details?.hasAttribute("open")).toBe(true);
    expect(screen.getByLabelText("開催日（任意）")).toBeTruthy();
    expect(screen.getByLabelText("回答締切（任意）")).toBeTruthy();
    expect(screen.getByLabelText("幹事からのメッセージ（任意）")).toBeTruthy();
  });

  it("falls back when clipboard writeText is denied", async () => {
    mockShelfCreation();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi
          .fn()
          .mockRejectedValue(new DOMException("denied", "NotAllowedError")),
      },
    });
    const execCommand = mockExecCommand(true);

    await createShelf();

    fireEvent.click(screen.getByRole("button", { name: /参加URLをコピー/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "参加URL（仲間に配る）をコピー" }),
    );

    await waitFor(() => {
      expect(screen.getByText("コピー済み")).toBeTruthy();
    });
    expect(execCommand).toHaveBeenCalledWith("copy");
  });

  it("shows manual copy guidance when all copy methods fail", async () => {
    mockShelfCreation();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi
          .fn()
          .mockRejectedValue(new DOMException("denied", "NotAllowedError")),
      },
    });
    mockExecCommand(false);

    await createShelf();

    fireEvent.click(screen.getByRole("button", { name: /参加URLをコピー/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "参加URL（仲間に配る）をコピー" }),
    );

    await screen.findByText(
      "コピーできませんでした。URL欄から手動でコピーしてください。",
    );
  });

  it("shows QR codes for generated shelf URLs", async () => {
    mockShelfCreation();

    await createShelf();

    fireEvent.click(screen.getByRole("button", { name: /QRコードを表示/ }));
    expect(
      await screen.findByAltText("参加URL（仲間に配る）のQRコード"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "参加URL（仲間に配る）のQRコードをPNGでダウンロード",
      }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "本棚を見る" }));
    expect(
      await screen.findByAltText("閲覧URL（読む専用）のQRコード"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "閲覧URL（読む専用）のQRコードをPNGでダウンロード",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "閲覧URL（読む専用）のURL" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "仲間を招待" }));
    fireEvent.click(screen.getByRole("button", { name: /参加URLをコピー/ }));
    expect(
      screen.getByRole("textbox", { name: "参加URL（仲間に配る）のURL" }),
    ).toBeTruthy();
  });

  it("downloads the generated QR code image", async () => {
    mockShelfCreation();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    await createShelf();
    fireEvent.click(screen.getByRole("button", { name: /QRコードを表示/ }));
    await screen.findByAltText("参加URL（仲間に配る）のQRコード");

    fireEvent.click(
      screen.getByRole("button", {
        name: "参加URL（仲間に配る）のQRコードをPNGでダウンロード",
      }),
    );

    expect(click).toHaveBeenCalled();
  });

  it("announces shelf creation errors", async () => {
    mockShelfCreationFailure();
    renderWithIntl(React.createElement(ShelfCreateForm));

    fireEvent.change(screen.getByLabelText("本棚名"), {
      target: { value: "同期会 2026" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));
    fireEvent.click(screen.getByRole("button", { name: "無料で本棚をつくる" }));

    const alert = await screen.findByRole("alert");
    expect(alert.getAttribute("aria-live")).toBe("assertive");
    expect(alert.textContent).toContain("時間をおいて再度お試しください");
  });

  it("renders English copy for the en locale", async () => {
    mockShelfCreation();
    renderWithIntl(React.createElement(ShelfCreateForm), { locale: "en" });

    expect(screen.getByLabelText("Shelf name")).toBeTruthy();
    expect(screen.getByText("Add dates or a message")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Shelf name"), {
      target: { value: "Class of 2026" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /18 or older/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Create a shelf for free" }),
    );

    await screen.findByText("Your shelf is ready");
    expect(screen.getByRole("tab", { name: "Invite friends" })).toBeTruthy();
  });

  it("requires agreeing to the terms (18+) before creating a shelf", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderWithIntl(React.createElement(ShelfCreateForm));

    fireEvent.change(screen.getByLabelText("本棚名"), {
      target: { value: "同期会 2026" },
    });
    const submit = screen.getByRole("button", {
      name: "無料で本棚をつくる",
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    const termsLink = screen.getByRole("link", { name: "利用規約" });
    expect(termsLink.getAttribute("href")).toBe("/legal/terms");

    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));
    expect(submit.disabled).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
