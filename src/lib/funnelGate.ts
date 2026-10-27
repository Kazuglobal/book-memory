import { prisma } from "./prisma";

/**
 * The book this interview already became, if any. The style and plan steps
 * send the reader to it instead of offering a second purchase. A failed book
 * is not counted: its owner may make the book again (UX-02, UX-10).
 */
export async function findActiveBookId(interviewId: string): Promise<string | null> {
  const existingBook = await prisma.book.findFirst({
    where: {
      interviewId,
      isLatest: true,
      status: { in: ["generating", "completed", "partial"] },
    },
    orderBy: { createdAt: "desc" },
  });
  return existingBook?.id ?? null;
}
