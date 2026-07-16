// @vitest-environment happy-dom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import GenerationBookStage from "@/components/GenerationBookStage";

describe("GenerationBookStage", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders page progress with the book stage", () => {
    render(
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

  it("defines reduced-motion rules that stop generation page animation", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "src/app/globals.css"),
      "utf8"
    );

    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(".generation-workshop__visual img");
    expect(css).toContain("animation: none !important");
  });
});
