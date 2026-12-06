"use client";

import ShelfArchive from "@/components/shelfArchive/ShelfArchive";
import type { ArchiveBook } from "@/components/shelfArchive/types";
import type { PageData } from "@/types";

const QA_ARCHIVE_SHARE_UUID = "22222222-3333-4444-8555-777777777777";

const SAMPLES: ReadonlyArray<[string, string | null, string, string | null]> = [
  ["夕暮れの体育館と約束", "佐藤花子", "storybook", "/style-previews/storybook.png"],
  ["はじめての遠足", "鈴木一郎", "watercolor", "/style-previews/watercolor.png"],
  ["母のカレーライス", null, "crayon", null],
  ["商店街のラムネ", "高橋健", "showa_retro", "/style-previews/showa-retro.png"],
  ["雪の日の帰り道、ふたりで歌った校歌のこと", "田中美咲", "ink_wash", "/style-previews/ink-wash.png"],
  ["夏休みの自由研究", "伊藤翔", "pencil_sketch", "/style-previews/pencil-sketch.png"],
  ["部室のラジオ", "渡辺真理", "pop_art", "/style-previews/pop-art.png"],
  ["祖父の船", "山本大輔", "oil_painting", "/style-previews/oil-painting.png"],
  ["walking home together", "Emily Clark", "anime_fantasy", "/style-previews/anime-fantasy.png"],
];

const QA_BOOKS: ArchiveBook[] = SAMPLES.map(([title, authorName, illustrationStyle, coverImagePath], index) => ({
  id: `qa_archive_book_${index + 1}`,
  title,
  authorName,
  isLatest: true,
  illustrationStyle,
  status: "completed",
  createdAt: new Date(Date.UTC(2026, 3, 1 + index * 3)).toISOString(),
  coverImagePath,
  likeCount: (index * 3) % 7,
  commentCount: index % 3,
  publicShareUuid: index === 2 ? null : QA_ARCHIVE_SHARE_UUID,
}));

async function loadQaPages(book: ArchiveBook): Promise<PageData[]> {
  // 通信の遅れを少しだけ再現して「読みこんでいます」も見えるようにする。
  await new Promise((resolve) => setTimeout(resolve, 350));
  return [0, 1, 2, 3].map((pageIndex) => ({
    id: `${book.id}-page-${pageIndex}`,
    pageIndex,
    text:
      pageIndex === 0
        ? `${book.title}。あの日のことを、いまでもはっきり覚えています。体育館のうしろの扉から、夕陽がまっすぐに差しこんでいました。`
        : `${pageIndex + 1}ページ目の本文です。みんなで笑った声が、校舎の廊下にいつまでも響いていました。`,
    imagePath: book.coverImagePath ?? "/style-previews/storybook.png",
    imageStatus: "completed",
  }));
}

const QA_GROUPS = ["3年A組", "3年B組", "3年C組"] as const;

export default function QaShelfArchive({
  count,
  withGroups = false,
}: {
  count: number;
  withGroups?: boolean;
}) {
  const sliced = QA_BOOKS.slice(0, Math.max(1, Math.min(QA_BOOKS.length, count))).map(
    (book, index) => (withGroups ? { ...book, groupName: QA_GROUPS[index % QA_GROUPS.length] } : book)
  );

  return (
    <ShelfArchive
      shelfName="QA 同窓会 2026"
      books={sliced}
      groups={withGroups ? QA_GROUPS : []}
      joinHref="/join/qa-token?from=shelf"
      shareUuid="qa-shelf-uuid"
      inProgressCount={2}
      isOwner={false}
      loadPages={loadQaPages}
    />
  );
}
