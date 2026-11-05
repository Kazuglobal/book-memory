import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { getOwnedBookIdsFromCookies } from "@/lib/bookOwnership";
import BookCard from "@/components/BookCard";
import { resolveCoverImagePath } from "@/lib/bookResponse";
import type { BookSummary, ShelfLink } from "@/types";
import { getShelfRows } from "@/lib/bookLayout";

async function EmptyLibraryState() {
  const t = await getTranslations("library");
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
        <p className="library-empty-card__eyebrow">{t("empty.eyebrow")}</p>
        <h2 id="empty-library-title">{t("empty.title")}</h2>
        <p>{t("empty.description")}</p>
      </div>
      <a href="/" className="library-empty-card__button">
        {t("empty.cta")}
      </a>
    </section>
  );
}

// 同じ棚の本が複数あっても、棚へのリンクは 1 つにする（先に出た順を保つ）。
function uniqueShelves(shelves: (ShelfLink | null)[]): ShelfLink[] {
  const seen = new Set<string>();
  return shelves.filter((shelf): shelf is ShelfLink => {
    if (!shelf || seen.has(shelf.shareUuid)) return false;
    seen.add(shelf.shareUuid);
    return true;
  }).map(({ shareUuid, name }) => ({ shareUuid, name }));
}

// F-4+: 自分の本がある本棚へ、ライブラリから戻れるように（重複は 1 つに）。
async function MyShelvesLinks({ shelves }: { shelves: ShelfLink[] }) {
  if (shelves.length === 0) return null;
  const t = await getTranslations("library");
  return (
    <nav className="shelf-return mb-6" aria-label={t("shelves.aria")}>
      <p className="shelf-return__note">{t("shelves.title")}</p>
      <ul className="flex flex-wrap gap-3">
        {shelves.map((shelf) => (
          <li key={shelf.shareUuid}>
            <a href={`/shelf/${shelf.shareUuid}`} className="shelf-return__link">
              {t("shelves.link", { name: shelf.name })}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

async function RecoveredBanner({ count }: { count: number }) {
  if (count <= 0) return null;
  const t = await getTranslations("library");
  return (
    <div
      role="status"
      className="mb-6 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-center text-sm text-green-800"
    >
      {t("recoveredBanner", { count })}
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

  const t = await getTranslations("library");
  const tCommon = await getTranslations("common");
  const ownedBookIds = await getOwnedBookIdsFromCookies();

  if (ownedBookIds.length === 0) {
    return (
      <div className="library-page">
        <RecoveredBanner count={recoveredCount} />
        <div className="library-page__header">
          <div>
            <p className="library-page__eyebrow">{t("eyebrow")}</p>
            <h1>{tCommon("myLibrary")}</h1>
          </div>
          <div className="library-page__actions">
            <a href="/shelf/new" className="library-page__action">
              {t("actions.createShelf")}
            </a>
            <a href="/" className="library-page__action">
              {t("actions.howItWorks")}
            </a>
          </div>
        </div>

        <EmptyLibraryState />

        <p className="text-sm text-sumi-light mt-6">
          {t.rich("recoverHint.empty", {
            link: (chunks) => (
              <a href="/recover" className="underline">
                {chunks}
              </a>
            ),
          })}
        </p>
      </div>
    );
  }

  const books = await prisma.book.findMany({
    where: {
      id: { in: ownedBookIds },
      isLatest: true,
      // A failed first book stays listed so its owner can reach the failure
      // screen and make it again (UX-05). A failed regeneration is never
      // isLatest, so the original book keeps its place.
      status: { in: ["completed", "partial", "generating", "failed"] },
    },
    orderBy: { createdAt: "desc" },
    include: {
      pages: {
        where: { pageIndex: 0 },
        select: { imagePath: true, imageStorageKey: true },
      },
      interview: {
        select: { shelf: { select: { shareUuid: true, name: true } } },
      },
    },
  });

  const shelves = uniqueShelves(
    books.map(({ interview }) => interview?.shelf ?? null)
  );

  const bookSummaries: BookSummary[] = books.map((b) => ({
    id: b.id,
    title: b.title,
    authorName: b.authorName,
    isLatest: b.isLatest,
    illustrationStyle: b.illustrationStyle as BookSummary["illustrationStyle"],
    status: b.status as BookSummary["status"],
    createdAt: b.createdAt.toISOString(),
    coverImagePath: resolveCoverImagePath(b, b.pages[0] ?? null),
    likeCount: 0,
    commentCount: 0,
  }));
  const shelfRows = getShelfRows(bookSummaries, 4);

  return (
    <div className="library-page">
      <RecoveredBanner count={recoveredCount} />
      <div className="library-page__header">
        <div>
          <p className="library-page__eyebrow">{t("eyebrow")}</p>
          <h1>{tCommon("myLibrary")}</h1>
          {bookSummaries.length > 0 && (
            <p className="library-page__count">
              {t("bookCount", { count: bookSummaries.length })}
            </p>
          )}
        </div>
        <div className="library-page__actions">
          <a href="/shelf/new" className="library-page__action">
            {t("actions.createShelf")}
          </a>
          <a href="/" className="library-page__action">
            {t("actions.howItWorks")}
          </a>
        </div>
      </div>

      <MyShelvesLinks shelves={shelves} />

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
        {t.rich("recoverHint.withBooks", {
          link: (chunks) => (
            <a href="/recover" className="underline">
              {chunks}
            </a>
          ),
        })}
      </p>
    </div>
  );
}
