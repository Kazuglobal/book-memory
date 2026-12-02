// i18n migration smoke tests for the "book" namespace: the viewer chrome and
// the regenerate card render the exact shipped Japanese copy through the ja
// catalog, and switch to English copy for the en locale.

import { describe, expect, it } from "vitest";
import React from "react";
import { renderMarkupWithIntl } from "@/test-utils/intl";
import BookViewer from "@/components/BookViewer";
import RegenerateCheckoutCard from "@/components/RegenerateCheckoutCard";
import type { PageData } from "@/types";

const pages: PageData[] = [
  {
    id: "page-1",
    pageIndex: 0,
    text: "はじめてのページ",
    imagePath: "/cover.png",
    imageStatus: "completed",
  },
  {
    id: "page-2",
    pageIndex: 1,
    text: "つぎのページ",
    imagePath: null,
    imageStatus: "pending",
  },
];

describe("book namespace i18n", () => {
  it("renders the Japanese viewer chrome with the shipped copy", () => {
    const markup = renderMarkupWithIntl(
      <BookViewer
        title="思い出の絵本"
        pages={pages}
        bookId="clxbookidvalidabcde12345"
      />
    );

    expect(markup).toContain("文字サイズ");
    expect(markup).toContain("まえ");
    expect(markup).toContain("つぎ");
    expect(markup).toContain("表紙");
    expect(markup).toContain("おもいだな");
    expect(markup).toContain("マイライブラリ");
  });

  it("renders the English viewer chrome for the en locale", () => {
    const markup = renderMarkupWithIntl(
      <BookViewer
        title="思い出の絵本"
        pages={pages}
        bookId="clxbookidvalidabcde12345"
      />,
      { locale: "en" }
    );

    expect(markup).toContain("Text size");
    expect(markup).toContain("Back");
    expect(markup).toContain("Next");
    expect(markup).toContain("Cover");
    expect(markup).toContain("Omoidana");
    expect(markup).toContain("My library");
    expect(markup).not.toContain("文字サイズ");
    expect(markup).not.toContain("マイライブラリ");
  });

  it("keeps the regenerate card Japanese copy exact", () => {
    const markup = renderMarkupWithIntl(
      <RegenerateCheckoutCard
        bookId="clxbookidvalidabcde12345"
        illustrationStyle="storybook"
      />
    );

    expect(markup).toContain("気に入らない？");
    expect(markup).toContain("この絵本を再生成する");
    expect(markup).toContain("スタンダード");
    expect(markup).toContain("カスタムプラン");
    expect(markup).toContain("メールアドレス（決済確認用）");
    expect(markup).toContain("再生成の決済へ進む");
    // 有料であることと金額の目安を、料金表より先に伝える（B-7）。
    expect(markup).toContain("再生成は有料です（¥680〜）");
  });

  it("renders the regenerate card in English with plan labels and plurals", () => {
    const markup = renderMarkupWithIntl(
      <RegenerateCheckoutCard
        bookId="clxbookidvalidabcde12345"
        illustrationStyle="storybook"
      />,
      { locale: "en" }
    );

    expect(markup).toContain("Regenerate this book");
    expect(markup).toContain("Standard");
    expect(markup).toContain("6 pages");
    expect(markup).toContain("10 pages");
    expect(markup).toContain("16 pages");
    expect(markup).toContain("Custom plan");
    expect(markup).toContain("Continue to regeneration checkout");
    expect(markup).toContain("Regenerating is a paid purchase (from ¥680)");
    expect(markup).not.toContain("ページ");
  });

  it("renders tailored upgrade copy when upgrading a free 2-page mini-book", () => {
    const jaMarkup = renderMarkupWithIntl(
      <RegenerateCheckoutCard
        bookId="clxbookidvalidabcde12345"
        illustrationStyle="storybook"
        isFreeBook
      />
    );
    expect(jaMarkup).toContain("無料ミニ絵本（2ページ）が完成しました");
    expect(jaMarkup).toContain("物語を広げて、フル絵本にアップグレード");
    expect(jaMarkup).toContain("フル絵本へアップグレードする");

    const enMarkup = renderMarkupWithIntl(
      <RegenerateCheckoutCard
        bookId="clxbookidvalidabcde12345"
        illustrationStyle="storybook"
        isFreeBook
      />,
      { locale: "en" }
    );
    expect(enMarkup).toContain("Your free 2-page mini-book is ready");
    expect(enMarkup).toContain("Expand into a full picture book");
    expect(enMarkup).toContain("Upgrade to a full book");
  });
});
