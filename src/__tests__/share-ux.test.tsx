// @vitest-environment happy-dom
// UX-11: on the public share page, arrow keys flipped to another book even
// while a reader was using the comment panel; closing the share sheet showed
// "could not copy"; a missing clipboard still said "copied"; a fake "Reply"
// sat under every comment; the share dialog's URL field had no name and its
// copy fallback reported success without checking.
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test-utils/intl";

const nav = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ uuid: "test-uuid" }),
  useRouter: () => ({ push: nav.push }),
}));

const engagement = {
  likeCount: 1,
  commentCount: 1,
  viewerLiked: false,
  canModerate: false,
  comments: [{ id: "c1", displayName: "花子", body: "なつかしい！", createdAt: "2026-10-01T00:00:00.000Z" }],
};

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  nav.push.mockReset();
});

describe("ShareEngagementPanel", () => {
  it("shows no fake Reply control under comments", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ success: true, data: engagement })));
    const { default: ShareEngagementPanel } = await import("@/components/ShareEngagementPanel");
    renderWithIntl(<ShareEngagementPanel shareUuid="11111111-2222-4333-8444-555555555555" />);

    await waitFor(() => expect(screen.getAllByText("なつかしい！").length).toBeGreaterThan(0));
    expect(screen.queryByText("Reply")).toBeNull();
  });

  it("treats closing the share sheet as a choice, not a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ success: true, data: engagement })));
    vi.stubGlobal("navigator", {
      ...navigator,
      share: vi.fn(async () => {
        throw new DOMException("Share canceled", "AbortError");
      }),
    });
    const { default: ShareEngagementPanel } = await import("@/components/ShareEngagementPanel");
    renderWithIntl(<ShareEngagementPanel shareUuid="11111111-2222-4333-8444-555555555555" />);

    await act(async () => {
      fireEvent.click(screen.getAllByTitle("共有")[0]);
    });
    expect(screen.queryByText("共有URLをコピーできませんでした")).toBeNull();
  });

  it("does not claim a copy that never happened", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ success: true, data: engagement })));
    vi.stubGlobal("navigator", { ...navigator, share: undefined, clipboard: undefined });
    document.execCommand = vi.fn(() => false);
    const { default: ShareEngagementPanel } = await import("@/components/ShareEngagementPanel");
    renderWithIntl(<ShareEngagementPanel shareUuid="11111111-2222-4333-8444-555555555555" />);

    await act(async () => {
      fireEvent.click(screen.getAllByTitle("共有")[0]);
    });
    expect(screen.queryByText("共有URLをコピーしました")).toBeNull();
    expect(await screen.findByText("共有URLをコピーできませんでした")).toBeTruthy();
  });
});

describe("ShareDialog", () => {
  it("names the URL field and reports a copy that failed", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
    document.execCommand = vi.fn(() => false);
    const { default: ShareDialog } = await import("@/components/ShareDialog");
    renderWithIntl(
      <ShareDialog bookId="clxbookabcdefghijklmnop" existingUuid="uuid-1" existingIsPublic />
    );

    const field = await screen.findByRole("textbox", { name: "共有URL" });
    await waitFor(() => expect((field as HTMLInputElement).value).toMatch(/\/share\/uuid-1$/));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    });
    expect(screen.queryByText("コピーしました！")).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/コピーできませんでした/);
  });
});

describe("ShareBookView keyboard", () => {
  it("leaves arrow keys to the comment panel instead of flipping to another book", async () => {
    vi.doMock("@/components/BookViewer", () => ({ default: () => <div data-testid="book-viewer" /> }));
    vi.doMock("@/components/ShareEngagementPanel", () => ({
      default: () => (
        <div className="share-engagement-panel">
          <button type="button">コメントを開く</button>
        </div>
      ),
    }));
    vi.doMock("@/lib/readBooks", () => ({ markBookAsRead: vi.fn() }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          success: true,
          data: {
            book: { id: "book_1", title: "なつのぼうけん", authorName: "花子", pages: [] },
            navigation: {
              previous: null,
              next: { uuid: "uuid-next", title: "ふゆのおはなし" },
              position: { current: 1, total: 3 },
            },
            shelf: null,
          },
        })
      )
    );
    vi.resetModules();
    const { default: ShareBookView } = await import("@/components/ShareBookView");
    renderWithIntl(<ShareBookView />);

    const panelButton = await screen.findByRole("button", { name: "コメントを開く" });
    panelButton.focus();
    fireEvent.keyDown(panelButton, { key: "ArrowDown" });
    expect(nav.push).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(nav.push).toHaveBeenCalledWith("/share/uuid-next");
  });

  // Adversarial review (2026-10-27, PLAUSIBLE): excluding every button and
  // link meant that after clicking e.g. the text-size buttons, ↓ scrolled
  // instead of opening the next book. Buttons have no arrow-key behaviour.
  it("keeps flipping books with arrow keys while a reader button has focus", async () => {
    vi.doMock("@/components/BookViewer", () => ({
      default: () => (
        <div data-testid="book-viewer">
          <button type="button">大</button>
          <input type="range" aria-label="位置" />
        </div>
      ),
    }));
    vi.doMock("@/components/ShareEngagementPanel", () => ({ default: () => null }));
    vi.doMock("@/lib/readBooks", () => ({ markBookAsRead: vi.fn() }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          success: true,
          data: {
            book: { id: "book_1", title: "なつのぼうけん", authorName: "花子", pages: [] },
            navigation: {
              previous: null,
              next: { uuid: "uuid-next", title: "ふゆのおはなし" },
              position: { current: 1, total: 3 },
            },
            shelf: null,
          },
        })
      )
    );
    vi.resetModules();
    const { default: ShareBookView } = await import("@/components/ShareBookView");
    renderWithIntl(<ShareBookView />);

    // A slider still keeps its own arrow keys.
    const slider = await screen.findByRole("slider", { name: "位置" });
    fireEvent.keyDown(slider, { key: "ArrowDown" });
    expect(nav.push).not.toHaveBeenCalled();

    const sizeButton = screen.getByRole("button", { name: "大" });
    sizeButton.focus();
    fireEvent.keyDown(sizeButton, { key: "ArrowDown" });
    expect(nav.push).toHaveBeenCalledWith("/share/uuid-next");
  });
});
