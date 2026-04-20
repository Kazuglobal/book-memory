-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Page" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookId" TEXT NOT NULL,
    "pageIndex" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "imagePath" TEXT,
    "imageStatus" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Page_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Page" ("bookId", "createdAt", "id", "imagePath", "imageStatus", "pageIndex", "text")
SELECT "bookId", "createdAt", "id", "imagePath", "imageStatus", "pageIndex", "text" FROM "Page";
DROP TABLE "Page";
ALTER TABLE "new_Page" RENAME TO "Page";
CREATE UNIQUE INDEX "Page_bookId_pageIndex_key" ON "Page"("bookId", "pageIndex");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
