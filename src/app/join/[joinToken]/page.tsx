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
      <section className="space-y-3">
        <p className="text-sm font-bold text-mint">参加ページ</p>
        <h1 className="text-3xl font-bold text-charcoal">この本棚に絵本を追加する</h1>
        <p className="text-base text-charcoal-light max-w-2xl">
          名前を登録してインタビューに進むと、完成した絵本が本棚に並びます。
        </p>
      </section>

      <ShelfJoinForm shelfName={shelf.name} joinToken={shelf.joinToken} />
    </div>
  );
}
