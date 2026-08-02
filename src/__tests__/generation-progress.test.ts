// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import GenerationProgress from "@/components/GenerationProgress";

const navigationMocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigationMocks.push }),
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
    }));

    expect(
      await screen.findByRole("heading", { name: "絵本の生成に失敗しました" })
    ).toBeTruthy();
    expect(screen.getByText("もう一度確認する")).toBeTruthy();
    expect(screen.getByText("サポートを見る")).toBeTruthy();
    expect(navigationMocks.push).not.toHaveBeenCalled();
  });
});
