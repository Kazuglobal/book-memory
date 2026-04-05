import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import BookViewer from "@/components/BookViewer";
import ShareDialog from "@/components/ShareDialog";
import type { PageData } from "@/types";

interface Props {
  params: { bookId: string };
}

export default async function BookPage({ params }: Props) {
  const book = await prisma.book.findUnique({
    where: { id: params.bookId },
    include: {
      pages: { orderBy: { pageIndex: "asc" } },
      shareLinks: { where: { isPublic: true }, take: 1 },
    },
  });

  if (!book) notFound();

  if (book.status === "generating") {
    redirect(`/generate/${params.bookId}`);
  }

  const pages: PageData[] = book.pages.map((p) => ({
    id: p.id,
    pageIndex: p.pageIndex,
    text: p.text,
    narration: p.narration,
    imagePath: p.imagePath,
    imageStatus: p.imageStatus as PageData["imageStatus"],
  }));

  const existingShareUuid = book.shareLinks[0]?.uuid ?? null;

  return (
    <div className="py-4">
      <BookViewer
        title={book.title}
        pages={pages}
        showShareButton={true}
        bookId={book.id}
      />
      <div className="mt-6">
        <ShareDialog bookId={book.id} existingUuid={existingShareUuid} />
      </div>
    </div>
  );
}
