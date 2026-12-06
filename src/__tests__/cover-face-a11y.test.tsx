// @vitest-environment happy-dom
// UX-12: the cover was one role="img" box, which made everything inside it —
// the title and the owner's "edit title" button — invisible to screen readers
// (axe nested-interactive). The title input had no name either.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl, withIntl } from "@/test-utils/intl";
import CoverFace from "@/components/CoverFace";

describe("CoverFace accessibility", () => {
  afterEach(() => {
    cleanup();
  });

  it("exposes the title and the edit button instead of hiding them in an image", () => {
    const { container } = renderWithIntl(
      <CoverFace
        title="アルバムの約束"
        coverImagePath="/api/books/book_1/cover"
        editable
        onStartTitleEdit={vi.fn()}
      />
    );

    // axe nested-interactive: nothing operable may sit inside an image role.
    expect(container.querySelector('[role="img"] button, [role="img"] input')).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "アルバムの約束" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "タイトルを編集できます" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "アルバムの約束 の表紙" })).toBeTruthy();
  });

  // 2026-12-05: ボタンは「編集」だけでは何を直すのか分からなかった。見える文字で言い、
  // その文字は読み上げの名前にも含まれる（label-in-name）。
  it.each([
    ["ja", "タイトルを編集"],
    ["en", "Edit title"],
  ] as const)("labels the edit button with what it edits (%s)", (locale, label) => {
    renderWithIntl(
      <CoverFace title="アルバムの約束" coverImagePath={null} editable onStartTitleEdit={vi.fn()} />,
      { locale }
    );

    const button = screen.getByRole("button", { name: new RegExp(label) });
    expect(button.textContent).toBe(label);
  });

  // 本棚の表紙と同じ作り: 右上の巻数の札（棚に並んでいる本だけ）と、題箋の名前。
  it("shows the shelf volume tag and the author like the shelf's cover", () => {
    const { container, rerender } = renderWithIntl(
      <CoverFace
        title="アルバムの約束"
        coverImagePath="/api/books/book_1/cover"
        authorName="和史"
        volumeLabel="07"
      />
    );
    expect(screen.getByText("No.07")).toBeTruthy();
    expect(screen.getByText("和史")).toBeTruthy();
    expect(screen.getByText("おもいだな")).toBeTruthy();

    rerender(
      withIntl(<CoverFace title="アルバムの約束" coverImagePath="/api/books/book_1/cover" />)
    );
    expect(container.querySelector(".archive-cover__badge")).toBeNull();
    expect(container.querySelector(".archive-cover__author")).toBeNull();
  });

  it("names the title input while editing", () => {
    renderWithIntl(
      <CoverFace
        title="アルバムの約束"
        coverImagePath={null}
        editable
        isEditingTitle
        editTitleValue="アルバムの約束"
        onChangeTitle={vi.fn()}
        onSaveTitle={vi.fn()}
        onCancelTitleEdit={vi.fn()}
      />
    );

    expect(screen.getByRole("textbox", { name: "絵本のタイトル" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "保存" }).getAttribute("type")).toBe("button");
  });
});
