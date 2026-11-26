// @vitest-environment happy-dom
// 持ち主の写真は、生成した絵と違って枠の形に合わせて撮られていない。スマホの絵の枠は
// 横長（幅 × 画面の高さの 45%）なので、枠いっぱいに切り抜くと縦の写真は顔が切れる
// （2026-11-26 の報告）。写真は全体を見せ、余った所は同じ写真をぼかして埋める。
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import MobileBookPage from "@/components/MobileBookPage";
import SpreadSheet from "@/components/SpreadSheet";
import type { PageData } from "@/types";

function page(imageUploaded: boolean | undefined): PageData {
  return {
    id: "page-0",
    pageIndex: 0,
    text: "本文です。",
    imagePath: "/api/books/book_1/pages/page-0/image",
    imageStatus: "completed",
    imageUploaded,
  };
}

const ALT = "1ページ目のイラスト";

afterEach(cleanup);

describe("a page whose picture is the owner's photo", () => {
  it("shows the whole photo on a phone page, over a blurred copy that only decorates", () => {
    const { container } = renderWithIntl(<MobileBookPage page={page(true)} />);

    const photo = screen.getByRole("img", { name: ALT });
    expect(photo.className).toContain("page-photo__image");
    expect(photo.className).not.toContain("object-cover");

    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(2);
    const backdrop = [...images].find((image) => image !== photo)!;
    expect(backdrop.getAttribute("alt")).toBe("");
    expect(backdrop.getAttribute("aria-hidden")).toBe("true");
    expect(backdrop.getAttribute("src")).toBe(photo.getAttribute("src"));
  });

  it("shows the whole photo on the picture half of a desktop spread", () => {
    renderWithIntl(
      <SpreadSheet sheet={{ mode: "image", pageIndex: 0 }} side="left" pages={[page(true)]} />
    );

    expect(screen.getByRole("img", { name: ALT }).className).toContain("page-photo__image");
  });
});

describe("a generated picture", () => {
  it.each([false, undefined])("still fills the frame (imageUploaded=%s)", (uploaded) => {
    const { container } = renderWithIntl(<MobileBookPage page={page(uploaded)} />);

    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByRole("img", { name: ALT }).className).toContain("object-cover");
  });
});
