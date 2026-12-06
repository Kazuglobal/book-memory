// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import CoverFace from "@/components/CoverFace";

afterEach(cleanup);

describe("CoverFace", () => {
  it("shows the cover picture when there is one", () => {
    renderWithIntl(<CoverFace title="北へ" coverImagePath="/api/books/b1/cover" />);
    expect(document.querySelector(".archive-cover__art")?.getAttribute("src")).toBe("/api/books/b1/cover");
  });

  // 絵が1枚も無い本は、待っても絵は来ない。「準備中」とは言わず、布の地に題名だけの表紙にする。
  it("never claims the illustration is being prepared when there is no picture", () => {
    renderWithIntl(<CoverFace title="北へ" coverImagePath={null} />);
    expect(document.querySelector(".archive-cover__art")).toBeNull();
    expect(document.body.textContent).not.toContain("準備中");
    expect(screen.getByRole("heading", { name: "北へ" })).toBeTruthy();
  });
});
