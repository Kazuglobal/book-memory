// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import GenerationProgress from "@/components/GenerationProgress";

const navigationMocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigationMocks,
}));

describe("GenerationProgress", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    navigationMocks.push.mockReset();
  });

  it("shows page progress and estimated remaining time", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: {
            status: "generating",
            phase: "illustrating",
            totalPages: 4,
            completedPages: 1,
            failedPages: 0,
            activePages: 2,
            progressPercent: 23,
            startedAt: "2026-05-14T00:00:00.000Z",
            pages: [
              { pageIndex: 0, imageStatus: "completed" },
              { pageIndex: 1, imageStatus: "generating" },
              { pageIndex: 2, imageStatus: "generating" },
              { pageIndex: 3, imageStatus: "pending" },
            ],
          },
        }),
      })
    );

    renderWithIntl(React.createElement(GenerationProgress, {
      bookId: "clxbookidvalidabcde12345",
      retryHref: "/style-select/clxinterviewabcdefghij",
    }));

    expect(await screen.findByText("ページに絵を描いています")).toBeTruthy();
    expect(screen.getByText("1/4ページ完成・2ページ作成中")).toBeTruthy();
    expect(screen.getByText("あと1〜3分ほど")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("23");
  });

  it("shows failure actions without redirecting", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: {
            status: "failed",
            phase: "failed",
            totalPages: 0,
            completedPages: 0,
            failedPages: 0,
            activePages: 0,
            progressPercent: 0,
            startedAt: "2026-05-14T00:00:00.000Z",
            pages: [],
          },
        }),
      })
    );

    renderWithIntl(React.createElement(GenerationProgress, {
      bookId: "clxbookidvalidabcde12345",
      retryHref: "/style-select/clxinterviewabcdefghij",
    }));

    expect(
      await screen.findByRole("heading", { name: "絵本の生成に失敗しました" })
    ).toBeTruthy();
    // UX-02: the failure screen offers a way to make the book again.
    expect(
      screen.getByRole("link", { name: "もう一度作る" }).getAttribute("href")
    ).toBe("/style-select/clxinterviewabcdefghij");
    expect(screen.getByRole("link", { name: "サポートを見る" }).getAttribute("href")).toBe(
      "/support"
    );
    // UX-R02: nothing on a failed book may still promise progress.
    expect(screen.queryByText("もう一度確認する")).toBeNull();
    expect(screen.queryByText("完成すると、自動で絵本を表示します")).toBeNull();
    expect(screen.queryByText("100%")).toBeNull();
    expect(navigationMocks.push).not.toHaveBeenCalled();
  });

  it("links English readers to the English support page", async () => {
    stubStatus({ status: "failed", phase: "failed" });

    renderWithIntl(
      React.createElement(GenerationProgress, {
        bookId: "clxbookidvalidabcde12345",
        retryHref: "/style-select/clxinterviewabcdefghij",
      }),
      { locale: "en" }
    );

    expect(
      (await screen.findByRole("link", { name: "Visit support" })).getAttribute("href")
    ).toBe("/en/support");
  });

  it("shows the failure right away when the server already knows the book failed", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));

    renderWithIntl(React.createElement(GenerationProgress, {
      bookId: "clxbookidvalidabcde12345",
      retryHref: "/style-select/clxinterviewabcdefghij",
      initialStatus: "failed",
    }));

    expect(screen.getByRole("heading", { name: "絵本の生成に失敗しました" })).toBeTruthy();
    expect(screen.queryByText("10%")).toBeNull();
  });

  it("stops asking for the status once the server answers 4xx", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: vi.fn().mockResolvedValue({ success: false, error: "絵本が見つかりません" }),
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithIntl(React.createElement(GenerationProgress, {
        bookId: "clxbookidvalidabcde12345",
        retryHref: "/style-select/clxinterviewabcdefghij",
      }));
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText("絵本が見つかりません")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  // Adversarial review (2026-10-27, PLAUSIBLE): stopping on every 4xx also
  // gave up on answers that pass — a rate limit, or an HTML 403 from the
  // edge — and the page never recovered on its own.
  it.each([
    ["a rate limit (429)", { status: 429, json: { success: false, error: "混み合っています" } }],
    ["an HTML 403 from the edge", { status: 403, json: null }],
  ])("keeps asking through %s", async (_label, answer) => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: answer.status,
        headers: new Headers({ "content-type": answer.json ? "application/json" : "text/html" }),
        json: answer.json ? vi.fn().mockResolvedValue(answer.json) : vi.fn().mockRejectedValue(new Error("not json")),
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithIntl(React.createElement(GenerationProgress, {
        bookId: "clxbookidvalidabcde12345",
        retryHref: "/style-select/clxinterviewabcdefghij",
      }));
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });

      expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("honors Retry-After before polling again", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(Response.json(
        { success: false, error: "混み合っています" },
        { status: 429, headers: { "Retry-After": "20" } }
      )));
      vi.stubGlobal("fetch", fetchMock);
      renderWithIntl(React.createElement(GenerationProgress, {
        bookId: "clxbookidvalidabcde12345",
        retryHref: "/style-select/clxinterviewabcdefghij",
      }));
      await act(async () => { await vi.advanceTimersByTimeAsync(19_999); });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  // B-6: 一部生成（全額返金）は説明を読ませるため自動で遷移せず、ボタンで開く。
  it("keeps a partial book on the refund explanation until the reader opens it", async () => {
    stubStatus({ status: "partial", phase: "done" });

    renderWithIntl(React.createElement(GenerationProgress, {
      bookId: "clxbookidvalidabcde12345",
      retryHref: "/style-select/clxinterviewabcdefghij",
    }));

    expect(await screen.findByText(/通常購入の返金は内容を確認して対応します/)).toBeTruthy();
    // The old behaviour redirected after 1.5s; wait past that.
    await new Promise((resolve) => setTimeout(resolve, 1800));
    expect(navigationMocks.push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "絵本を開く" }));
    expect(navigationMocks.push).toHaveBeenCalledWith("/book/clxbookidvalidabcde12345");
  });

  it("still opens a fully completed book automatically", async () => {
    stubStatus({ status: "completed", phase: "done" });

    renderWithIntl(React.createElement(GenerationProgress, {
      bookId: "clxbookidvalidabcde12345",
      retryHref: "/style-select/clxinterviewabcdefghij",
    }));

    await waitFor(
      () => expect(navigationMocks.push).toHaveBeenCalledWith("/book/clxbookidvalidabcde12345"),
      { timeout: 3000 }
    );
    expect(screen.queryByRole("button", { name: "絵本を開く" })).toBeNull();
  });
});

function stubStatus(overrides: { status: string; phase: string }) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({
        success: true,
        data: {
          ...overrides,
          totalPages: 4,
          completedPages: 3,
          failedPages: 1,
          activePages: 0,
          progressPercent: 100,
          startedAt: "2026-05-14T00:00:00.000Z",
          pages: [
            { pageIndex: 0, imageStatus: "completed" },
            { pageIndex: 1, imageStatus: "completed" },
            { pageIndex: 2, imageStatus: "completed" },
            { pageIndex: 3, imageStatus: "failed" },
          ],
        },
      }),
    })
  );
}
