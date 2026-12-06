// @vitest-environment happy-dom
// 持ち主の写真は枠の形に合わせて撮られていない。スマホの絵の枠は横長（幅 × 画面の
// 高さの 45%）なので、枠いっぱいに切り抜くと縦の写真は顔が切れる（2026-11-26 の報告）。
// 写真は全体を見せ、余った所は同じ写真をぼかして埋める。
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

// 2026-12-05 の報告: 生成した絵も切れた（縦長の絵の人物の頭が、スマホの横長の枠で切れた）。
// 画像モデルは横長・縦長・4:3 をばらばらに返すので、どの枠にも合わない。生成した絵も
// 写真と同じく全体を見せる。
describe("a generated picture", () => {
  it.each([false, undefined])(
    "is shown whole on a phone page too, over a blurred copy (imageUploaded=%s)",
    (uploaded) => {
      const { container } = renderWithIntl(<MobileBookPage page={page(uploaded)} />);

      const picture = screen.getByRole("img", { name: ALT });
      expect(picture.className).toContain("page-photo__image");
      expect(picture.className).not.toContain("object-cover");
      const backdrop = container.querySelector("img.page-photo__backdrop");
      expect(backdrop?.getAttribute("aria-hidden")).toBe("true");
      expect(backdrop?.getAttribute("alt")).toBe("");
    }
  );

  it("is shown whole on the picture half of a desktop spread", () => {
    renderWithIntl(
      <SpreadSheet sheet={{ mode: "image", pageIndex: 0 }} side="left" pages={[page(false)]} />
    );

    expect(screen.getByRole("img", { name: ALT }).className).toContain("page-photo__image");
  });
});
