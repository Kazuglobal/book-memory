import { prisma } from "@/lib/prisma";
import { canEditBookById } from "@/lib/bookOwnership";
import { notFound, redirect } from "next/navigation";
import BookViewer from "@/components/BookViewer";
import ShareDialog from "@/components/ShareDialog";
import RegenerateCheckoutCard from "@/components/RegenerateCheckoutCard";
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

  if (book.status === "failed") {
    notFound();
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
  const editable = await canEditBookById(book.id);

  return (
    <div className="py-4">
      <BookViewer
        title={book.title}
        pages={pages}
        showShareButton={true}
        bookId={book.id}
        editable={editable}
      />
      {editable && (
        <div className="mt-6">
          <ShareDialog bookId={book.id} existingUuid={existingShareUuid} />
        </div>
      )}
      {editable &&
        book.isLatest &&
        (book.status === "completed" || book.status === "partial") && (
          <div className="mt-6">
            <RegenerateCheckoutCard
              bookId={book.id}
              illustrationStyle={book.illustrationStyle}
            />
          </div>
        )}
    </div>
  );
}
