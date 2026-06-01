import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import GenerationProgress from "@/components/GenerationProgress";
import { canEditBookById } from "@/lib/bookOwnership";

interface Props {
  params: Promise<{ bookId: string }>;
}

export default async function GeneratePage({ params }: Props) {
  const { bookId } = await params;
  const book = await prisma.book.findUnique({
    where: { id: bookId },
  });

  if (!book) notFound();

  const canEdit = await canEditBookById(bookId);

  if (!canEdit) notFound();

  if (book.status === "completed" || book.status === "partial") {
    redirect(`/book/${bookId}`);
  }

  return <GenerationProgress bookId={bookId} />;
}
