import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import GenerationProgress from "@/components/GenerationProgress";
import { canEditBookById } from "@/lib/bookOwnership";

interface Props {
  params: { bookId: string };
}

export default async function GeneratePage({ params }: Props) {
  const book = await prisma.book.findUnique({
    where: { id: params.bookId },
  });

  if (!book) notFound();

  const canEdit = await canEditBookById(params.bookId);

  if (!canEdit) notFound();

  if (book.status === "completed" || book.status === "partial") {
    redirect(`/book/${params.bookId}`);
  }

  return <GenerationProgress bookId={params.bookId} />;
}
