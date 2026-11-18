import { prisma } from "@/lib/prisma";
import { shelfDisplayedBookWhere } from "@/lib/shelfView";

/**
 * 本棚の中でのこの本の巻数（1 始まり）。棚の並び（components/shelfArchive/types.ts の
 * orderShelfBooks: 本の createdAt の古い順、同じ時刻なら id の順）で、この本より前に
 * 並ぶ本を数えて 1 を足す。棚に並んでいる本（shelfDisplayedBookWhere）だけを数える。
 *
 * 呼ぶのは、その本が棚に並んでいると分かっているときだけにする（並んでいない本にも
 * 「前に並ぶ本の数 + 1」を返してしまうため）。
 */
export async function getShelfVolumeNumber(
  shelfId: string,
  book: { id: string; createdAt: Date },
  now: Date = new Date()
): Promise<number> {
  const before = await prisma.shelfBook.count({
    where: {
      shelfId,
      book: {
        ...shelfDisplayedBookWhere(now),
        OR: [
          { createdAt: { lt: book.createdAt } },
          { createdAt: book.createdAt, id: { lt: book.id } },
        ],
      },
    },
  });
  return before + 1;
}
