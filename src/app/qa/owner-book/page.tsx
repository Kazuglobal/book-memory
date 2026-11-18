import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OwnerBookView from "@/components/ownerBook/OwnerBookView";
import type { PageData } from "@/types";

// QAハーネスは検索エンジンに載せない(監査U-4)
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// 生成される本文は 200〜300 字（prompts.ts）。長い方と短い方を混ぜる。
const LONG_TEXT =
  "あの頃、僕の視界はいつもまっすぐ前だけを向いていた。スタジアムの眩しい照明、観客の大歓声。" +
  "夢見ていたプロ野球の世界に飛び込み、僕は背番号を背負ってマウンドに立ったんだ。" +
  "そこは厳しい勝負の世界で、毎日が自分の限界との戦いだった。ただただ、ボールを投げ続けることだけが" +
  "僕の人生のすべてで、それ以外の景色なんて目に入る余裕もなかった。けれど、ある秋の夕方、" +
  "誰もいないグラウンドで見上げた空の色だけは、いまでもはっきり覚えている。";

const SHORT_TEXT = "この一冊は、これからも本棚でみんなの帰りを待っています。";

const IMAGES = [
  "/style-previews/storybook.png",
  "/style-previews/watercolor.png",
  "/style-previews/showa-retro.png",
  "/style-previews/ink-wash.png",
];

const PAGES: PageData[] = [0, 1, 2, 3, 4].map((pageIndex) => ({
  id: `qa-owner-page-${pageIndex}`,
  pageIndex,
  text: `${pageIndex + 1}ページ目。${pageIndex === 4 ? SHORT_TEXT : LONG_TEXT}`,
  imagePath: IMAGES[pageIndex % IMAGES.length],
  imageStatus: "completed",
}));

// /book/[bookId] は Prisma と所有者クッキーにぶら下がったサーバコンポーネントなので、
// 表紙の場面 → 詳細シート → よむ、だけを DB なしの固定データで開く入口。
// ?shelf=0 で「本棚に並んでいない本」（No. の札なし）になる。
// ?edit=1 で持ち主の編集ボタンが出る（保存は API が無いので失敗する。Esc などの確認用）。
export default async function QaOwnerBookPage({
  searchParams,
}: {
  searchParams: Promise<{ shelf?: string; edit?: string }>;
}) {
  // /qa/book-viewer と同じく本番ビルドでは存在しない扱いにする(監査 A-10)
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  const { shelf, edit } = await searchParams;
  const onShelf = shelf !== "0";

  return (
    <div className="owner-book-shell -mt-8 pb-4">
      <OwnerBookView
        book={{
          id: "qa_owner_book",
          title: "マウンドを降りて、見つけた景色",
          authorName: "太郎",
          illustrationStyle: "storybook",
          status: "completed",
          createdAt: "2026-05-02T00:00:00.000Z",
          coverImagePath: "/style-previews/storybook.png",
          publicShareUuid: onShelf ? "22222222-3333-4444-8555-777777777777" : null,
        }}
        pages={PAGES}
        editable={edit === "1"}
        volumeLabel={onShelf ? "02" : null}
        shelfName={onShelf ? "QA 同窓会 2026" : null}
        share={{
          existingUuid: onShelf ? "22222222-3333-4444-8555-777777777777" : null,
          existingIsPublic: onShelf,
        }}
      >
        <p className="mt-6 text-sm text-ink-3" data-testid="qa-owner-book-below">
          QA: owner book page (share settings and regeneration go here)
        </p>
      </OwnerBookView>
    </div>
  );
}
