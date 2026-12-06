"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import type { ShelfSortKey } from "@/lib/shelfSort";
import type { BookSummary } from "@/types";

interface Props {
  books: readonly (BookSummary & { publicShareUuid?: string | null })[];
  readSet: ReadonlySet<string>;
  selectedIndex?: number;
  onSelect?: (index: number) => void;
  sortKey?: ShelfSortKey;
  onSortChange?: (key: ShelfSortKey) => void;
  showSort?: boolean;
  showUnread?: boolean;
  /** 見本の棚（LP）: 共有ページへのリンクも、未読・準備中の注記も付けない。 */
  demo?: boolean;
  /** 複数の棚が同じページに並ぶとき、nav のランドマーク名を区別する。 */
  navLabel?: string;
}

/**
 * canvas にはアクセシビリティツリーが無い。3Dの棚だけだと
 * スクリーンリーダーからは「何冊あるのか」すら分からないので、
 * 同じ内容を素のリンク一覧としても必ず置いておく。
 *
 * 実際の棚では表紙を並べた一覧も見せる。スクリーンリーダー向けの
 * 共有リンク一覧は引き続き残す。
 */
export default function ShelfAccessibleList({ books, readSet, selectedIndex = 0, onSelect, sortKey, onSortChange, showSort = false, showUnread = false, demo = false, navLabel }: Props) {
  const t = useTranslations("shelfView");
  const railRef = useRef<HTMLDivElement>(null);
  const previousIndex = useRef(selectedIndex);

  useEffect(() => {
    if (previousIndex.current === selectedIndex) return;
    previousIndex.current = selectedIndex;
    const rail = railRef.current;
    const selected = rail?.querySelector<HTMLElement>(`[data-testid="shelf3d-rail-book-${selectedIndex}"]`);
    if (!rail || !selected) return;
    const railBounds = rail.getBoundingClientRect();
    const bookBounds = selected.getBoundingClientRect();
    rail.scrollTo({
      left: rail.scrollLeft + bookBounds.left - railBounds.left - (railBounds.width - bookBounds.width) / 2,
      behavior: "smooth",
    });
  }, [selectedIndex]);

  if (books.length === 0) {
    return null;
  }

  return (
    <>
    {!demo && onSelect && (
      <section className="overflow-hidden rounded-3xl border border-line bg-paper-deep shadow-book" aria-label={t("shelf3d.listTitle")} data-testid="shelf3d-book-rail">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-6">
          <h2 className="app-display text-lg text-ink sm:text-xl">{t("shelf3d.listTitle")}</h2>
          <span className="shrink-0 rounded-full bg-paper-card px-3 py-1 text-sm font-bold tabular-nums text-ink-2">
            {t("shelf3d.bookCount", { count: books.length })}
          </span>
        </div>
        {showSort && sortKey && onSortChange && (
          <div className="mt-3 flex gap-1 px-4 md:hidden" role="group" aria-label={t("sort.label")}>
            {(["newest", "name"] as const).map((key) => (
              <button key={key} type="button" onClick={() => onSortChange(key)} aria-pressed={sortKey === key} className={`rounded-full px-3 py-1.5 text-xs font-bold ${sortKey === key ? "bg-ink text-white" : "bg-paper-card text-ink-2"}`}>
                {t(`sort.${key}`)}
              </button>
            ))}
          </div>
        )}
        <div ref={railRef} className="overflow-x-auto px-4 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6">
          <div className="flex w-max min-w-full justify-center gap-2 sm:gap-5">
            {books.map((book, index) => (
              <button
                key={book.id}
                type="button"
                onClick={() => onSelect(index)}
                aria-label={t("shelf3d.selectBook", { title: book.title })}
                aria-pressed={selectedIndex === index}
                className={`group flex shrink-0 flex-col items-center text-center sm:w-[136px] ${books.length <= 2 ? "w-[138px]" : "w-[110px]"}`}
                data-testid={`shelf3d-rail-book-${index}`}
              >
                <span className={`relative block overflow-hidden rounded-r-md rounded-l-sm border-[3px] bg-[#536a77] shadow-[6px_7px_0_rgba(41,30,22,.2)] transition-transform group-hover:-translate-y-1 sm:h-[162px] sm:w-[116px] ${books.length <= 2 ? "h-[168px] w-[120px]" : "h-[134px] w-[96px]"} ${selectedIndex === index ? "border-accent ring-2 ring-accent/30" : "border-[#8d8175]"}`}>
                  {book.coverImagePath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={book.coverImagePath} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    // 数字や英字の長い連なりは折り返せず、中央寄せのまま両端が欠けていた。
                    // 中央へは auto margin で寄せる: 文字を大きくして収まらないときは上から並び、1 行目が欠けない。
                    <span className="flex h-full bg-gradient-to-b from-[#516b79] to-[#263a46] px-2 text-center font-serif text-sm font-bold leading-relaxed text-white">
                      <span className="m-auto line-clamp-4 [overflow-wrap:anywhere]">{book.title}</span>
                    </span>
                  )}
                  {showUnread && !readSet.has(book.id) && <span className="absolute right-1 top-1 rounded-full bg-accent-strong px-1.5 py-0.5 text-xs font-bold text-white">{t("card.unread")}</span>}
                </span>
                <span className="mt-2 line-clamp-2 min-h-10 w-full text-sm font-bold leading-5 text-ink [overflow-wrap:anywhere]">{book.title}</span>
              </button>
            ))}
          </div>
        </div>
        <div aria-hidden="true" className="mt-2 h-3 border-y border-[#8b5837] bg-[#b9855c] shadow-[0_5px_0_#755038]" />
        <div className="h-2" />
      </section>
    )}
    <nav className="sr-only" aria-label={navLabel ?? t("shelf3d.listTitle")}>
      <h2>{t("shelf3d.listTitle")}</h2>
      <p>{t("shelf3d.listHint")}</p>
      <ul>
        {books.map((book) => (
          <li key={book.id}>
            {demo ? (
              <span>
                {t("shelf3d.listItem", {
                  title: book.title,
                  authorName: book.authorName || t("card.anonymous"),
                })}
              </span>
            ) : book.publicShareUuid ? (
              <a href={`/share/${book.publicShareUuid}`}>
                {t("shelf3d.listItem", {
                  title: book.title,
                  authorName: book.authorName || t("card.anonymous"),
                })}
                {!readSet.has(book.id) ? ` (${t("card.unread")})` : ""}
              </a>
            ) : (
              <span>
                {t("shelf3d.listItem", {
                  title: book.title,
                  authorName: book.authorName || t("card.anonymous"),
                })}
                {` (${t("card.sharePreparing")})`}
              </span>
            )}
          </li>
        ))}
      </ul>
    </nav>
    </>
  );
}
