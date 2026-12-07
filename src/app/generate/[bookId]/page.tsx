import { prisma } from "@/lib/prisma";
import { FREE_PLAN_KEY } from "@/lib/constants";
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

  // UX-02: where "make it again" leads if this generation fails. A failed
  // regeneration goes back to the original book (its regenerate card); a
  // failed first book goes back to the style choice, which never redirects
  // away to a failed book.
  const payment = await prisma.payment.findUnique({
    where: { bookId },
    select: { type: true, sourceBookId: true, plan: true },
  });
  const retryHref =
    payment?.type === "regenerate" && payment.sourceBookId
      ? `/book/${payment.sourceBookId}`
      : `/style-select/${book.interviewId}`;

  return (
    <GenerationProgress
      bookId={bookId}
      retryHref={retryHref}
      initialStatus={book.status === "failed" ? "failed" : "generating"}
      isFreeBook={payment?.plan === FREE_PLAN_KEY}
    />
  );
}
