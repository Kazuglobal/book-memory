// @vitest-environment happy-dom
// UX-R09: on a cover without art, a title with a long unbroken run (digits,
// latin) overflowed the 82px mini cover sideways; centred, it lost both ends
// ("E2Eのおもいで 1793083718095" showed as "…79308371809…").
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import ShelfAccessibleList from "@/components/shelf3d/ShelfAccessibleList";

const TITLE = "E2Eのおもいで 1793083718095";

afterEach(() => {
  cleanup();
});

describe("shelf mini cover titles", () => {
  it("wraps a long unbroken title inside the mini cover and caps its lines", () => {
    renderWithIntl(
      <ShelfAccessibleList
        books={[
          {
            id: "clxbookabcdefghijklmnop",
            title: TITLE,
            authorName: "幹事 さくら",
            isLatest: true,
            illustrationStyle: "watercolor",
            status: "completed",
            createdAt: "2026-10-27T00:00:00.000Z",
            coverImagePath: null,
            likeCount: 0,
            commentCount: 0,
          },
        ]}
        readSet={new Set()}
        onSelect={() => {}}
      />
    );

    const coverTitle = screen
      .getAllByText(TITLE)
      .find((node) => node.closest("span.overflow-hidden") && node.className.includes("line-clamp"));
    expect(coverTitle, "title on the mini cover").toBeTruthy();
    expect(coverTitle!.className).toContain("line-clamp-4");
    expect(coverTitle!.className).toContain("[overflow-wrap:anywhere]");
    // Review (2026-10-29): with a 20px browser font four lines are 114px in a
    // 110px cover. Centred by align-items, both the first and the last line lost
    // 2px; auto margins centre only while it fits, so the first line stays whole.
    expect(coverTitle!.className).toContain("m-auto");
    expect(coverTitle!.parentElement!.className).not.toContain("items-center");

    const caption = screen.getAllByText(TITLE).find((node) => node.className.includes("line-clamp-2"));
    expect(caption!.className).toContain("[overflow-wrap:anywhere]");
  });

  it("lets the shelf card titles break a long unbroken run too", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    const start = css.indexOf(".realistic-book-card__title {");
    const rule = css.slice(start, css.indexOf("}", start));
    expect(rule).toContain("overflow-wrap: anywhere");
  });
});
