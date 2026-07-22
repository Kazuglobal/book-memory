import { prisma } from "@/lib/prisma";
import { getOwnedBookIdsFromCookies } from "@/lib/bookOwnership";
import BookCard from "@/components/BookCard";
import { resolveImagePath } from "@/lib/bookResponse";
import type { BookSummary } from "@/types";
import { getShelfRows } from "@/lib/bookLayout";

function EmptyLibraryState() {
  return (
    <section className="library-empty-card" aria-labelledby="empty-library-title">
      <div className="library-empty-card__art" aria-hidden>
        <div className="library-empty-card__shelf library-empty-card__shelf--top">
          <span />
          <span />
          <span />
        </div>
        <div className="library-empty-card__first-book">
          <span />
        </div>
        <div className="library-empty-card__shelf library-empty-card__shelf--bottom">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
      <div className="library-empty-card__copy">
        <p className="library-empty-card__eyebrow">最初の一冊</p>
        <h2 id="empty-library-title">まだ絵本がありません</h2>
        <p>最初の一冊を作って、思い出を本棚に並べましょう。</p>
      </div>
      <a href="/" className="library-empty-card__button">
        つくり方を見て始める
      </a>
    </section>
  );
}

function RecoveredBanner({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <div
      role="status"
      className="mb-6 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-center text-sm text-green-800"
    >
      ✅ {count}冊の絵本を復元しました。マイライブラリに追加されています。
    </div>
  );
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ recovered?: string }>;
}) {
  const { recovered } = await searchParams;
  const parsedRecovered = Number.parseInt(recovered ?? "", 10);
  // Clamp: the real redeem flow passes a small positive count (books.length).
  // A hand-crafted ?recovered=9999 is harmless (React-escaped, no XSS) but the
  // clamp keeps the cosmetic banner from showing an implausible number.
  const recoveredCount =
    Number.isFinite(parsedRecovered) && parsedRecovered > 0
      ? Math.min(parsedRecovered, 999)
      : 0;

  const ownedBookIds = await getOwnedBookIdsFromCookies();

  if (ownedBookIds.length === 0) {
    return (
      <div className="library-page">
        <RecoveredBanner count={recoveredCount} />
        <div className="library-page__header">
          <div>
            <p className="library-page__eyebrow">私の本棚</p>
            <h1>マイライブラリ</h1>
          </div>
          <div className="library-page__actions">
            <a href="/shelf/new" className="library-page__action">
              共有本棚をつくる
            </a>
            <a href="/" className="library-page__action">
              つくり方を見る
            </a>
          </div>
        </div>

        <EmptyLibraryState />

        <p className="text-sm text-sumi-light mt-6">
          以前購入した絵本が表示されない場合は{" "}
          <a href="/recover" className="underline">
            購入した絵本を復元する
          </a>
        </p>
      </div>
    );
  }

  const books = await prisma.book.findMany({
    where: {
      id: { in: ownedBookIds },
      isLatest: true,
      status: { in: ["completed", "partial", "generating"] },
    },
    orderBy: { createdAt: "desc" },
    include: {
      pages: {
        where: { pageIndex: 0 },
        select: { imagePath: true, imageStorageKey: true },
      },
    },
  });

  const bookSummaries: BookSummary[] = books.map((b) => ({
    id: b.id,
    title: b.title,
    authorName: b.authorName,
    isLatest: b.isLatest,
    illustrationStyle: b.illustrationStyle as BookSummary["illustrationStyle"],
    status: b.status as BookSummary["status"],
    createdAt: b.createdAt.toISOString(),
    coverImagePath: b.pages[0] ? resolveImagePath(b.pages[0]) : null,
    likeCount: 0,
    commentCount: 0,
  }));
  const shelfRows = getShelfRows(bookSummaries, 4);

  return (
    <div className="library-page">
      <RecoveredBanner count={recoveredCount} />
      <div className="library-page__header">
        <div>
          <p className="library-page__eyebrow">私の本棚</p>
          <h1>マイライブラリ</h1>
          {bookSummaries.length > 0 && (
            <p className="library-page__count">
              {bookSummaries.length}冊の絵本
            </p>
          )}
        </div>
        <div className="library-page__actions">
          <a href="/shelf/new" className="library-page__action">
            共有本棚をつくる
          </a>
          <a href="/" className="library-page__action">
            つくり方を見る
          </a>
        </div>
      </div>

      {bookSummaries.length === 0 ? (
        <EmptyLibraryState />
      ) : (
        <div className="bookshelf-scene flex flex-col gap-8">
          {shelfRows.map((row, rowIndex) => (
            <section key={`shelf-row-${rowIndex}`} className="bookshelf-row">
              <div className="bookshelf-row__back" />
              <div className="bookshelf-row__grid">
                {row.map((book) => (
                  <BookCard key={book.id} book={book} />
                ))}
              </div>
              <div className="bookshelf-row__plank" />
            </section>
          ))}
        </div>
      )}

      <p className="text-sm text-sumi-light mt-8">
        別の端末やブラウザで購入した絵本が見当たらない場合は{" "}
        <a href="/recover" className="underline">
          購入した絵本を復元する
        </a>
      </p>
    </div>
  );
}
