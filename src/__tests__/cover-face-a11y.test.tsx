// @vitest-environment happy-dom
// UX-12: the cover was one role="img" box, which made everything inside it —
// the title and the owner's "edit title" button — invisible to screen readers
// (axe nested-interactive). The title input had no name either.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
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
