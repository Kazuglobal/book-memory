"use client";

// LP の見本本棚。実際の本棚ページ（/shelf/[shareUuid]）と同じ曲面の本棚
// （ShelfArchive）を、LP の言語に合わせて埋め込み・デモモードでそのまま動かす。
// WebGL / three.js を一切使わず CSS 3D だけで動くため、どの端末でもすぐに
// 本物の本棚と同じ見た目とアニメーションを見せられる。

import { useCallback, useMemo } from "react";
import { NextIntlClientProvider } from "next-intl";
import ShelfArchive from "@/components/shelfArchive/ShelfArchive";
import type { ArchiveBook } from "@/components/shelfArchive/types";
import jaBook from "@/messages/ja/book.json";
import jaCommon from "@/messages/ja/common.json";
import jaShelfView from "@/messages/ja/shelfView.json";
import enBook from "@/messages/en/book.json";
import enCommon from "@/messages/en/common.json";
import enShelfView from "@/messages/en/shelfView.json";
import type { Locale } from "./copy";
import { type BookData, sampleArchivePages, toArchiveBooks } from "./sampleShelf";

const ARCHIVE_MESSAGES = {
  ja: {
    book: jaBook,
    common: jaCommon,
    shelfView: jaShelfView,
  },
  en: {
    book: enBook,
    common: enCommon,
    shelfView: enShelfView,
  },
} as const;

interface Props {
  books: readonly BookData[];
  locale: Locale;
  /** 本棚の上帯・読み上げ用の名前。 */
  shelfName: string;
  /** 一定間隔（ms）で次の本へ自動で送る。未指定なら自動送りなし。 */
  autoAdvanceMs?: number;
  /** 埋め込み枠の高さなどを差し替えるクラス名。 */
  className?: string;
}

export function LandingShelfArchive({
  books,
  locale,
  shelfName,
  autoAdvanceMs,
  className,
}: Props) {
  const archiveBooks = useMemo(() => toArchiveBooks(books), [books]);
  const loadPages = useCallback(
    async (book: ArchiveBook) => sampleArchivePages(book.id, books, locale),
    [books, locale]
  );

  return (
    <NextIntlClientProvider
      locale={locale}
      messages={ARCHIVE_MESSAGES[locale]}
      timeZone="Asia/Tokyo"
    >
      <ShelfArchive
        demo
        embedded
        shelfName={shelfName}
        books={archiveBooks}
        loadPages={loadPages}
        autoAdvanceMs={autoAdvanceMs}
        className={className}
      />
    </NextIntlClientProvider>
  );
}
