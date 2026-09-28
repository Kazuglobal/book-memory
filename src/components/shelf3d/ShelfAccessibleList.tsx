"use client";

import { useTranslations } from "next-intl";
import type { BookSummary } from "@/types";

interface Props {
  books: readonly (BookSummary & { publicShareUuid?: string | null })[];
  readSet: ReadonlySet<string>;
  /** 見本の棚（LP）: 共有ページへのリンクも、未読・準備中の注記も付けない。 */
  demo?: boolean;
}

/**
 * canvas にはアクセシビリティツリーが無い。3Dの棚だけだと
 * スクリーンリーダーからは「何冊あるのか」すら分からないので、
 * 同じ内容を素のリンク一覧としても必ず置いておく。
 *
 * 目で見る人には出さないが display:none にはしない（それだと
 * 読み上げからも消える）。
 */
export default function ShelfAccessibleList({ books, readSet, demo = false }: Props) {
  const t = useTranslations("shelfView");

  if (books.length === 0) {
    return null;
  }

  return (
    <nav className="sr-only" aria-label={t("shelf3d.listTitle")}>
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
  );
}
