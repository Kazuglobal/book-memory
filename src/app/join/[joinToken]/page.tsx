import { notFound } from "next/navigation";
import type { Metadata } from "next";
import ShelfJoinForm from "@/components/ShelfJoinForm";
import { prisma } from "@/lib/prisma";
import { isValidUuid } from "@/lib/validation";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function JoinShelfPage({
  params,
}: {
  params: Promise<{ joinToken: string }>;
}) {
  const { joinToken } = await params;
  if (!isValidUuid(joinToken)) {
    notFound();
  }

  const shelf = await prisma.shelf.findUnique({
    where: { joinToken },
    select: { id: true, name: true, joinToken: true },
  });

  if (!shelf) {
    notFound();
  }

  return (
    <div className="flex flex-col gap-8 py-4">
      <section className="relative border-l-[3px] border-ink pl-[18px] space-y-2">
        <span aria-hidden className="absolute -left-[3px] top-0 h-8 w-[3px] bg-mint" />
        <p className="text-xs font-bold text-ink-3">参加ページ</p>
        <h1 className="app-display text-[2.05rem] leading-[1.32] text-ink [text-wrap:balance]">
          この本棚に、<span className="whitespace-nowrap">あなたの一冊を</span>
        </h1>
        <p className="text-base text-ink-2 max-w-2xl leading-loose">
          名前を入れてインタビューに答えると、完成した絵本がみんなの本棚に並びます。
        </p>
      </section>

      <ShelfJoinForm shelfName={shelf.name} joinToken={shelf.joinToken} />
    </div>
  );
}
