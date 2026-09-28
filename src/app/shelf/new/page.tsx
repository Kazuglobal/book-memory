import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import ShelfCreateForm from "@/components/ShelfCreateForm";
import { publicPageMetadata } from "@/lib/seo";

// 幹事が本棚をつくる入口。LP の CTA の行き先なので検索にも出す。
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shelfCreate.meta");
  return {
    title: t("title"),
    description: t("description"),
    ...publicPageMetadata("/shelf/new"),
  };
}

export default async function NewShelfPage() {
  const t = await getTranslations("shelfCreate");

  return (
    <div className="shelf-create-page flex flex-col gap-5 py-0 sm:gap-9 sm:py-5">
      <section className="mx-auto max-w-2xl space-y-2 text-center">
        <h1 className="app-display text-[1.85rem] leading-[1.3] text-ink [text-wrap:balance] sm:text-[2.85rem]">
          {t("page.title")}
        </h1>
        <p className="mx-auto max-w-xl text-[13px] leading-loose text-ink-2 sm:text-base">
          {t("page.lead")}
        </p>
      </section>

      <ShelfCreateForm />
    </div>
  );
}
