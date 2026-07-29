// @vitest-environment happy-dom
import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import ShareDialog from "@/components/ShareDialog";
import { renderWithIntl } from "@/test-utils/intl";

function stubFetch(response: unknown) {
  const fetchMock = vi.fn(async () => ({
    json: async () => response,
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("ShareDialog public/private toggle", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows the share URL and a 非公開にする button when the link is public", () => {
    renderWithIntl(
      <ShareDialog
        bookId="book_1"
        existingUuid="550e8400-e29b-41d4-a716-446655440000"
        existingIsPublic={true}
      />
    );

    expect(screen.getByDisplayValue(/\/share\/550e8400/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "非公開にする" })).toBeTruthy();
  });

  it("sends PATCH isPublic=false and switches to the private state", async () => {
    const fetchMock = stubFetch({ success: true, data: { updated: true } });

    renderWithIntl(
      <ShareDialog
        bookId="book_1"
        existingUuid="550e8400-e29b-41d4-a716-446655440000"
        existingIsPublic={true}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "非公開にする" }));

    await waitFor(() => {
      expect(screen.getByText(/現在は非公開です/)).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/books/book_1/share",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ isPublic: false }),
      })
    );
    expect(screen.queryByDisplayValue(/\/share\//)).toBeNull();
  });

  it("shows the private state with a ふたたび公開する button when the link is private", () => {
    renderWithIntl(
      <ShareDialog
        bookId="book_1"
        existingUuid="550e8400-e29b-41d4-a716-446655440000"
        existingIsPublic={false}
      />
    );

    expect(screen.getByText(/現在は非公開です/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "ふたたび公開する" })).toBeTruthy();
    expect(screen.queryByDisplayValue(/\/share\//)).toBeNull();
  });

  it("sends PATCH isPublic=true and restores the share URL", async () => {
    const fetchMock = stubFetch({ success: true, data: { updated: true } });

    renderWithIntl(
      <ShareDialog
        bookId="book_1"
        existingUuid="550e8400-e29b-41d4-a716-446655440000"
        existingIsPublic={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "ふたたび公開する" }));

    await waitFor(() => {
      expect(screen.getByDisplayValue(/\/share\/550e8400/)).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/books/book_1/share",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ isPublic: true }),
      })
    );
  });

  it("keeps the current state and shows an error when PATCH fails", async () => {
    stubFetch({ success: false, error: "公開設定の変更に失敗しました" });

    renderWithIntl(
      <ShareDialog
        bookId="book_1"
        existingUuid="550e8400-e29b-41d4-a716-446655440000"
        existingIsPublic={true}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "非公開にする" }));

    await waitFor(() => {
      expect(screen.getByText("公開設定の変更に失敗しました")).toBeTruthy();
    });
    expect(screen.getByDisplayValue(/\/share\/550e8400/)).toBeTruthy();
  });

  it("still shows the create button when no share link exists", () => {
    renderWithIntl(<ShareDialog bookId="book_1" existingUuid={null} existingIsPublic={false} />);

    expect(screen.getByRole("button", { name: "共有リンクをつくる" })).toBeTruthy();
  });

  it("renders English copy in the en locale", () => {
    renderWithIntl(
      <ShareDialog
        bookId="book_1"
        existingUuid="550e8400-e29b-41d4-a716-446655440000"
        existingIsPublic={true}
      />,
      { locale: "en" }
    );

    expect(screen.getByText("Share with family")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Make private" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
  });
});
