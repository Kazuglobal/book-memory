// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
              joinToken: "550e8400-e29b-41d4-a716-446655440000",
              shareUuid: "660e8400-e29b-41d4-a716-446655440000",
              createdAt: "2026-04-10T00:00:00.000Z",
            },
          },
        }),
      })
    );
  }

  async function createShelf() {
    render(React.createElement(ShelfCreateForm));

    fireEvent.change(screen.getByLabelText("本棚名"), {
      target: { value: "同期会 2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "本棚をつくる（無料）" }));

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
    render(React.createElement(ShelfCreateForm));

    expect(screen.getByText(/外部AIサービス/)).toBeTruthy();
    expect(screen.getByText(/機微情報は入力しないでください/)).toBeTruthy();
  });

  it("falls back when clipboard writeText is denied", async () => {
    mockShelfCreation();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")),
      },
    });
    const execCommand = mockExecCommand(true);

    await createShelf();

    fireEvent.click(screen.getAllByRole("button", { name: "コピー" })[0]);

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
        writeText: vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")),
      },
    });
    mockExecCommand(false);

    await createShelf();

    fireEvent.click(screen.getAllByRole("button", { name: "コピー" })[0]);

    await screen.findByText("コピーできませんでした。URL欄から手動でコピーしてください。");
  });

  it("shows QR codes for generated shelf URLs", async () => {
    mockShelfCreation();

    await createShelf();

    expect(await screen.findByAltText("参加URL（仲間に配る）のQRコード")).toBeTruthy();
    expect(await screen.findByAltText("閲覧URL（読む専用）のQRコード")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "PNGをダウンロード" })).toHaveLength(2);
  });

  it("downloads the generated QR code image", async () => {
    mockShelfCreation();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await createShelf();
    await screen.findByAltText("参加URL（仲間に配る）のQRコード");

    fireEvent.click(screen.getAllByRole("button", { name: "PNGをダウンロード" })[0]);

    expect(click).toHaveBeenCalled();
  });
});
