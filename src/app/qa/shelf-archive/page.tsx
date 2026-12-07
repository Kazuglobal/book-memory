import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QaShelfArchive from "./QaShelfArchive";

// QAハーネスは検索エンジンに載せない(監査U-4)
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// /shelf/[shareUuid] は Prisma と所有者クッキーにぶら下がったサーバコンポーネントなので、
// 曲面の本棚だけを DB なしの固定データで開く入口。?count=1..9 で冊数を変えられる。
export default async function QaShelfArchivePage({
  searchParams,
}: {
  searchParams: Promise<{ count?: string; groups?: string }>;
}) {
  // /qa/book-viewer と同じく本番ビルドでは存在しない扱いにする(監査 A-10)
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  const { count, groups } = await searchParams;
  const parsed = Number.parseInt(count ?? "", 10);
  const withGroups = groups === "1" || groups === "true";

  return (
    <div className="flex flex-col gap-8 py-4">
      <div className="-mt-12">
        <QaShelfArchive count={Number.isFinite(parsed) ? parsed : 9} withGroups={withGroups} />
      </div>
      <p className="text-sm text-ink-3">QA: curved shelf archive</p>
    </div>
  );
}
