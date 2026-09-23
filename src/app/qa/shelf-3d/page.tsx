import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Shelf3DExperience, {
  type Shelf3DCard,
} from "@/components/shelf3d/Shelf3DExperience";

// QAハーネスは検索エンジンに載せない(監査U-4)
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// 3D本棚は WebGL とポインタ操作の塊で、サーバコンポーネント＋Prisma に
// ぶら下がった /shelf/[shareUuid] のままではブラウザテストを書けない。
// /qa/book-viewer と同じ考え方で、DBに依存しない固定データの入口を用意する。
const QA_SHARE_UUID = "22222222-3333-4444-8555-666666666666";

const QA_BOOKS: Shelf3DCard[] = [
  {
    id: "qa_shelf_book_1",
    title: "夕暮れの体育館と約束",
    authorName: "QA Reader",
    isLatest: true,
    illustrationStyle: "storybook",
    status: "completed",
    createdAt: "2026-05-02T00:00:00.000Z",
    coverImagePath: "/style-previews/storybook.png",
    likeCount: 7,
    commentCount: 3,
    publicShareUuid: QA_SHARE_UUID,
  },
  {
    id: "qa_shelf_book_2",
    title: "はじめての遠足",
    authorName: "鈴木一郎",
    isLatest: true,
    illustrationStyle: "watercolor",
    status: "completed",
    createdAt: "2026-04-18T00:00:00.000Z",
    coverImagePath: "/style-previews/watercolor.png",
    likeCount: 2,
    commentCount: 0,
    publicShareUuid: QA_SHARE_UUID,
  },
  {
    id: "qa_shelf_book_3",
    title: "母のカレーライス",
    authorName: null,
    isLatest: true,
    illustrationStyle: "crayon",
    status: "completed",
    createdAt: "2026-04-01T00:00:00.000Z",
    // 表紙が無い絵本。手続き的なフォールバック表紙の確認用。
    coverImagePath: null,
    likeCount: 0,
    commentCount: 1,
    publicShareUuid: QA_SHARE_UUID,
  },
];

export default function QaShelf3DPage() {
  // /qa/book-viewer と同じく本番ビルドでは存在しない扱いにする(監査 A-10)
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <div className="flex flex-col gap-6 py-4">
      <h1 className="app-display text-2xl text-ink">QA: 3D bookshelf</h1>
      <div className="relative left-1/2 w-[min(calc(100vw-1rem),1400px)] -translate-x-1/2 px-4 sm:px-6">
        <Shelf3DExperience
          shelfName="QA 同窓会"
          books={QA_BOOKS}
          joinHref="/join/qa-token?from=shelf"
          shareUuid="qa-shelf-uuid"
        />
      </div>
    </div>
  );
}
