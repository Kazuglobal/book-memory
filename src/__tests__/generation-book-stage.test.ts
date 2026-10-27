// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl, withIntl } from "@/test-utils/intl";
import GenerationBookStage from "@/components/GenerationBookStage";

describe("GenerationBookStage", () => {
  afterEach(cleanup);

  it("keeps actual page progress alongside the decorative memories", () => {
    renderWithIntl(React.createElement(GenerationBookStage, {
      phase: "illustrating", progressPercent: 45, totalPages: 4,
      completedPages: 2, activePages: 1, failedPages: 1,
    }));
    expect(screen.getByText("ただいま、絵本を制作中です")).toBeTruthy();
    expect(screen.getByText("2/4ページ完成・1ページ作成中")).toBeTruthy();
    expect(screen.getByText("1ページの画像を再確認しています")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("45");
    expect(screen.getByTestId("memory-flow-scene").getAttribute("aria-hidden")).toBe("true");
  });

  it.each(["writing", "illustrating", "finishing"] as const)(
    "shows all six memories even without page data during %s", (phase) => {
      const { container } = renderWithIntl(React.createElement(GenerationBookStage, {
        phase, progressPercent: 10,
      }));
      for (const words of ["放課後の帰り道", "夕暮れの商店街", "雨の日の窓辺", "夏休みの風鈴", "手紙を待つ時間", "遠くから聞こえる祭りばやし"]) {
        expect(screen.getByText(words)).toBeTruthy();
      }
      expect(container.querySelectorAll("[data-memory] svg")).toHaveLength(6);
      expect(screen.queryByTestId("memory-flow-still")).toBeNull();
    },
  );

  it("preserves memory elements and timing through progress and phase updates", () => {
    const { container, rerender } = renderWithIntl(React.createElement(GenerationBookStage, {
      phase: "writing", progressPercent: 10,
    }));
    const moments = Array.from(container.querySelectorAll("[data-memory]"));
    const styles = moments.map((moment) => moment.getAttribute("style"));
    for (const phase of ["writing", "illustrating", "finishing"] as const) {
      rerender(withIntl(React.createElement(GenerationBookStage, {
        phase, progressPercent: 70, totalPages: 6, completedPages: 4,
      })));
      Array.from(container.querySelectorAll("[data-memory]")).forEach((moment, i) => {
        expect(moment).toBe(moments[i]);
        expect(moment.getAttribute("style")).toBe(styles[i]);
      });
    }
  });

  it.each([
    ["done", "絵本ができました", "絵本ができあがりました"],
    ["failed", "制作が止まりました", "絵本の生成に失敗しました"],
  ] as const)("replaces the moving memories with a still book on %s", (phase, text, heading) => {
    const { container, rerender } = renderWithIntl(React.createElement(GenerationBookStage, {
      phase: "illustrating", progressPercent: 50,
    }));
    rerender(withIntl(React.createElement(GenerationBookStage, { phase, progressPercent: 100 })));
    expect(container.querySelectorAll("[data-memory]")).toHaveLength(0);
    expect(screen.getByTestId("memory-flow-still").textContent).toBe(text);
    expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
  });

  it("keeps the progress meter for a finished book", () => {
    renderWithIntl(React.createElement(GenerationBookStage, { phase: "done", progressPercent: 100 }));
    expect(screen.getByRole("progressbar")).toBeTruthy();
  });

  // UX-R02: a stopped book must not show "100%" or promise to open by itself.
  it("drops the meter and the waiting promises once generation has failed", () => {
    renderWithIntl(React.createElement(GenerationBookStage, {
      phase: "failed", progressPercent: 100, waiting: false,
    }));
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText("100%")).toBeNull();
    expect(screen.queryByText("完成すると、自動で絵本を表示します")).toBeNull();
  });

  it("promises to open the book automatically only while it is being made", () => {
    renderWithIntl(React.createElement(GenerationBookStage, {
      phase: "illustrating", progressPercent: 40, waiting: true,
    }));
    expect(screen.getByText("完成すると、自動で絵本を表示します")).toBeTruthy();
  });

  it("renders English memories and progress", () => {
    renderWithIntl(React.createElement(GenerationBookStage, {
      phase: "illustrating", progressPercent: 45, totalPages: 4,
      completedPages: 2, activePages: 1,
    }), { locale: "en" });
    expect(screen.getByText("The walk home from school")).toBeTruthy();
    expect(screen.getByText("Festival music in the distance")).toBeTruthy();
    expect(screen.getByText("2 of 4 pages done · 1 in progress")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "We're creating your book right now" })).toBeTruthy();
  });
});
