import { prisma } from "@/lib/prisma";
import { canEditBookById } from "@/lib/bookOwnership";
import { resolveImagePath } from "@/lib/bookResponse";
import { notFound, redirect } from "next/navigation";
import BookViewer from "@/components/BookViewer";
import ShareDialog from "@/components/ShareDialog";
import RegenerateCheckoutCard from "@/components/RegenerateCheckoutCard";
import type { PageData } from "@/types";

interface Props {
  params: Promise<{ bookId: string }>;
}

export default async function BookPage({ params }: Props) {
  const { bookId } = await params;
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      pages: { orderBy: { pageIndex: "asc" } },
      shareLinks: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  if (!book) {
    notFound();
    return null;
  }

  const editable = await canEditBookById(book.id);

  if (!editable) {
    notFound();
    return null;
  }

  if (book.status === "generating") {
    redirect(`/generate/${bookId}`);
    return null;
  }

  if (book.status === "failed") {
    notFound();
    return null;
  }

  const pages: PageData[] = book.pages.map((p) => ({
    id: p.id,
    pageIndex: p.pageIndex,
    text: p.text,
    imagePath: resolveImagePath(p),
    imageStatus: p.imageStatus as PageData["imageStatus"],
  }));

  const existingShareLink = book.shareLinks[0] ?? null;
  const existingShareUuid = existingShareLink?.uuid ?? null;
  const existingShareIsPublic = existingShareLink?.isPublic ?? true;

  return (
    <div className="share-reader-shell py-4">
      <BookViewer
        title={book.title}
        pages={pages}
        showShareButton={true}
        bookId={book.id}
        editable={editable}
      />
      {editable && (
        <div className="mt-6">
          <ShareDialog
            bookId={book.id}
            existingUuid={existingShareUuid}
            existingIsPublic={existingShareIsPublic}
          />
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
