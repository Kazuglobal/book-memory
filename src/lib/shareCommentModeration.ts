import "server-only";

import { prisma } from "@/lib/prisma";
import { assertCanEditBook, getBookOwnerCookieName } from "@/lib/bookOwnership";
import {
  assertCanManageShelf,
  getShelfOwnerCookieName,
} from "@/lib/shelfOwnership";

// Review PR-3: comments on a public share page are removable by the book's
// owner and by the organizer of the shelf the book is displayed on. Both are
// checked against the signed httpOnly ownership cookies, never a client-sent
// flag. "Displayed on" means a ShelfBook row: Interview.shelfId alone survives
// the organizer removing the book (or it never being published there).
const SHELF_OWNER_COOKIE_PREFIX = getShelfOwnerCookieName("");

export async function canModerateBookComments(
  request: Request,
  bookId: string,
): Promise<boolean> {
  // Anonymous visitors carry no ownership cookie; skip the DB for them.
  const cookieHeader = request.headers.get("cookie") ?? "";
  if (
    !cookieHeader.includes(`${getBookOwnerCookieName(bookId)}=`) &&
    !cookieHeader.includes(SHELF_OWNER_COOKIE_PREFIX)
  ) {
    return false;
  }

  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: {
      ownerTokenSalt: true,
      shelfBooks: {
        select: { shelf: { select: { id: true, ownerTokenSalt: true } } },
      },
    },
  });
  if (!book) return false;

  if (await assertCanEditBook(request, bookId, book.ownerTokenSalt)) {
    return true;
  }

  return book.shelfBooks.some(({ shelf }) =>
    assertCanManageShelf(request, shelf.id, shelf.ownerTokenSalt),
  );
}
