"use client";

import { useTranslations } from "next-intl";
import type { PageData } from "@/types";

interface MobileBookPageProps {
  page: PageData;
  textClassName?: string;
}

/**
 * Single full-width mobile page: a large illustration on top with the page's
 * text as a caption below — the "open a picture book to one page" feel,
 * instead of squeezing a two-column spread into a narrow screen.
 */
export default function MobileBookPage({ page, textClassName }: MobileBookPageProps) {
  const t = useTranslations("book.page");
  return (
    <article className="mobile-book-page">
      <div className="mobile-book-page__art">
        {page.imagePath ? (
          <img
            src={page.imagePath}
            alt={t("illustrationAlt", { pageNumber: page.pageIndex + 1 })}
            className="h-full w-full object-cover select-none"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-charcoal-light bg-charcoal/5 font-serif">
            {t("illustrationPreparing")}
          </div>
        )}
      </div>

      <div className="mobile-book-page__caption">
        <p className={`select-none ${textClassName ?? ""}`.trim()}>
          {page.text}
        </p>

        <div className="picture-book-sheet__pageno">{page.pageIndex + 1}</div>
      </div>
    </article>
  );
}
