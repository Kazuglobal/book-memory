// @vitest-environment happy-dom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import GenerationBookStage from "@/components/GenerationBookStage";
import {
  getDrawingPage,
  toFrameStates,
} from "@/components/generation/ProjectorScene";

const SIX_PAGES = [
  { pageIndex: 0, imageStatus: "completed" },
  { pageIndex: 1, imageStatus: "completed" },
  { pageIndex: 2, imageStatus: "generating" },
  { pageIndex: 3, imageStatus: "pending" },
  { pageIndex: 4, imageStatus: "pending" },
  { pageIndex: 5, imageStatus: "pending" },
];

describe("GenerationBookStage", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders page progress with the book stage", () => {
    renderWithIntl(
      React.createElement(GenerationBookStage, {
        phase: "illustrating",
        progressPercent: 45,
        totalPages: 4,
        completedPages: 2,
        activePages: 1,
        failedPages: 0,
        pages: [
          { pageIndex: 0, imageStatus: "completed" },
          { pageIndex: 1, imageStatus: "completed" },
          { pageIndex: 2, imageStatus: "generating" },
          { pageIndex: 3, imageStatus: "pending" },
        ],
      })
    );

    expect(screen.getByText("ただいま、絵本を制作中です")).toBeTruthy();
    expect(screen.getByText("ページに絵を描く")).toBeTruthy();
    expect(screen.getByText("2/4ページ完成・1ページ作成中")).toBeTruthy();
    expect(screen.getByText("45%")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("45");
  });

  it("renders English copy for the en locale", () => {
    renderWithIntl(
      React.createElement(GenerationBookStage, {
        phase: "illustrating",
        progressPercent: 45,
        totalPages: 4,
        completedPages: 2,
        activePages: 1,
        failedPages: 0,
        pages: [
          { pageIndex: 0, imageStatus: "completed" },
          { pageIndex: 1, imageStatus: "completed" },
          { pageIndex: 2, imageStatus: "generating" },
          { pageIndex: 3, imageStatus: "pending" },
        ],
      }),
      { locale: "en" }
    );

    expect(screen.getByText("We're creating your book right now")).toBeTruthy();
    expect(screen.getByText("Draw the pages")).toBeTruthy();
    expect(screen.getByText("2 of 4 pages done · 1 in progress")).toBeTruthy();
  });

  it("defines reduced-motion rules that stop the projector animation", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "src/components/generation/projector.css"),
      "utf8"
    );
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));

    expect(reduced).toContain(".projector *");
    expect(reduced).toContain("animation: none !important");
  });

  it("hides the decorative projector scene from assistive tech", () => {
    renderWithIntl(
      React.createElement(GenerationBookStage, {
        phase: "writing",
        progressPercent: 10,
      })
    );

    expect(screen.getByTestId("projector-scene").getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("heading", { name: "ただいま、絵本を制作中です" })).toBeTruthy();
    expect(screen.getByRole("progressbar")).toBeTruthy();
  });

  it("runs the countdown leader while the story is being written", () => {
    renderWithIntl(
      React.createElement(GenerationBookStage, {
        phase: "writing",
        progressPercent: 10,
      })
    );

    const countdown = screen.getByTestId("projector-countdown");
    expect(countdown.textContent).toBe("54321");
    expect(screen.queryByTestId("projector-card")).toBeNull();
  });

  it.each([
    ["illustrating", "3ページ目の絵を\n描いています"],
    ["finishing", "絵本を仕上げています"],
    ["done", "絵本ができました"],
    ["failed", "制作が止まりました"],
  ] as const)("shows an intertitle card for the %s phase", (phase, text) => {
    renderWithIntl(
      React.createElement(GenerationBookStage, {
        phase,
        progressPercent: 50,
        totalPages: 6,
        completedPages: 2,
        pages: SIX_PAGES,
      })
    );

    const card = screen.getByTestId("projector-card");
    expect(card.textContent).toContain(text);
    expect(screen.queryByTestId("projector-countdown")).toBeNull();
  });

  it("shows the frame count on the illustrating card", () => {
    renderWithIntl(
      React.createElement(GenerationBookStage, {
        phase: "illustrating",
        progressPercent: 50,
        totalPages: 6,
        completedPages: 2,
      })
    );

    expect(screen.getByTestId("projector-card").textContent).toContain("2 / 6 ページ");
  });

  it("maps page statuses onto film frames in page order", () => {
    const { container } = renderWithIntl(
      React.createElement(GenerationBookStage, {
        phase: "illustrating",
        progressPercent: 45,
        pages: [
          { pageIndex: 2, imageStatus: "generating" },
          { pageIndex: 0, imageStatus: "completed" },
          { pageIndex: 3, imageStatus: "failed" },
          { pageIndex: 1, imageStatus: "pending" },
        ],
      })
    );

    const states = Array.from(
      container.querySelectorAll(".projector__frame")
    ).map((frame) => frame.getAttribute("data-state"));
    expect(states).toEqual(["completed", "pending", "generating", "failed"]);
  });

  it("shows six blank frames before pages exist", () => {
    const { container } = renderWithIntl(
      React.createElement(GenerationBookStage, {
        phase: "writing",
        progressPercent: 8,
      })
    );

    const frames = container.querySelectorAll(".projector__frame--pending");
    expect(frames).toHaveLength(6);
  });

  it("stops every projector animation once the film has failed", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "src/components/generation/projector.css"),
      "utf8"
    );

    expect(css).toMatch(/\.projector--failed \*,[^{]*\{\s*animation: none !important;/);
  });
});

describe("getDrawingPage", () => {
  it("picks the page being drawn, not completed + 1", () => {
    expect(
      getDrawingPage([
        { pageIndex: 0, imageStatus: "completed" },
        { pageIndex: 1, imageStatus: "failed" },
        { pageIndex: 2, imageStatus: "generating" },
        { pageIndex: 3, imageStatus: "pending" },
      ])
    ).toBe(3);
  });

  it("handles pages finishing out of order", () => {
    expect(
      getDrawingPage([
        { pageIndex: 2, imageStatus: "generating" },
        { pageIndex: 1, imageStatus: "completed" },
        { pageIndex: 0, imageStatus: "pending" },
      ])
    ).toBe(3);
  });

  it("falls back to the first page not started yet", () => {
    expect(
      getDrawingPage([
        { pageIndex: 0, imageStatus: "completed" },
        { pageIndex: 1, imageStatus: "queued" },
      ])
    ).toBe(2);
  });

  it("returns null when nothing is left to draw or pages are unknown", () => {
    expect(getDrawingPage([])).toBeNull();
    expect(
      getDrawingPage([
        { pageIndex: 0, imageStatus: "completed" },
        { pageIndex: 1, imageStatus: "failed" },
      ])
    ).toBeNull();
  });
});

describe("toFrameStates", () => {
  it("fills the blank strip when the book is done without page data", () => {
    expect(toFrameStates([], "done")).toEqual(Array(6).fill("completed"));
    expect(toFrameStates([], "writing")).toEqual(Array(6).fill("pending"));
  });

  it("treats unknown statuses as pending", () => {
    expect(toFrameStates([{ pageIndex: 0, imageStatus: "queued" }])).toEqual([
      "pending",
    ]);
  });
});
