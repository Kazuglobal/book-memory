-- CreateTable
CREATE TABLE "Interview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "status" TEXT NOT NULL DEFAULT 'active',
    "shelfId" TEXT,
    "authorName" TEXT,
    "ownerTokenSalt" TEXT,
    "previewStorageKey" TEXT,
    "previewStyle" TEXT,
    "previewGeneratedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Interview_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "Shelf" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "InterviewTurn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "interviewId" TEXT NOT NULL,
    "turnIndex" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InterviewTurn_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "Interview" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Book" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "interviewId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "authorName" TEXT,
    "ownerTokenSalt" TEXT,
    "isLatest" BOOLEAN NOT NULL DEFAULT true,
    "illustrationStyle" TEXT NOT NULL DEFAULT 'watercolor',
    "status" TEXT NOT NULL DEFAULT 'generating',
    "coverStorageKey" TEXT,
    "coverStatus" TEXT NOT NULL DEFAULT 'pending',
    "coverPrompt" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Book_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "Interview" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Page" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookId" TEXT NOT NULL,
    "pageIndex" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "imagePath" TEXT,
    "imageStorageKey" TEXT,
    "imageStatus" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Page_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "interviewId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'initial',
    "illustrationStyle" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL,
    "amountYen" INTEGER NOT NULL,
    "stripeSessionId" TEXT NOT NULL,
    "stripePaymentIntent" TEXT,
    "ownerClaimToken" TEXT,
    "sourceBookId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "shelfPackId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "bookId" TEXT,
    CONSTRAINT "Payment_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "Interview" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_shelfPackId_fkey" FOREIGN KEY ("shelfPackId") REFERENCES "ShelfPack" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Payment_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RecoveryToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jtiHash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "consumedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Shelf" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "eventDate" DATETIME,
    "answerDeadline" DATETIME,
    "description" TEXT,
    "joinToken" TEXT NOT NULL,
    "shareUuid" TEXT NOT NULL,
    "ownerTokenSalt" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ShelfPack" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shelfId" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "seatsTotal" INTEGER NOT NULL,
    "seatsUsed" INTEGER NOT NULL DEFAULT 0,
    "amountYen" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "stripeSessionId" TEXT NOT NULL,
    "stripePaymentIntent" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ShelfPack_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "Shelf" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ShelfBook" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shelfId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShelfBook_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "Shelf" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ShelfBook_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ShareLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookId" TEXT NOT NULL,
    "uuid" TEXT NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShareLink_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BookLike" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookId" TEXT NOT NULL,
    "visitorIdHash" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BookLike_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BookComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BookComment_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "attempts" INTEGER NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "Interview_shelfId_idx" ON "Interview"("shelfId");

-- CreateIndex
CREATE UNIQUE INDEX "InterviewTurn_interviewId_turnIndex_key" ON "InterviewTurn"("interviewId", "turnIndex");

-- CreateIndex
CREATE INDEX "Book_interviewId_idx" ON "Book"("interviewId");

-- CreateIndex
CREATE UNIQUE INDEX "Page_bookId_pageIndex_key" ON "Page"("bookId", "pageIndex");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_stripeSessionId_key" ON "Payment"("stripeSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_bookId_key" ON "Payment"("bookId");

-- CreateIndex
CREATE INDEX "Payment_interviewId_idx" ON "Payment"("interviewId");

-- CreateIndex
CREATE INDEX "Payment_sourceBookId_idx" ON "Payment"("sourceBookId");

-- CreateIndex
CREATE INDEX "Payment_shelfPackId_idx" ON "Payment"("shelfPackId");

-- CreateIndex
CREATE UNIQUE INDEX "RecoveryToken_jtiHash_key" ON "RecoveryToken"("jtiHash");

-- CreateIndex
CREATE INDEX "RecoveryToken_email_createdAt_idx" ON "RecoveryToken"("email", "createdAt");

-- CreateIndex
CREATE INDEX "RecoveryToken_expiresAt_idx" ON "RecoveryToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Shelf_joinToken_key" ON "Shelf"("joinToken");

-- CreateIndex
CREATE UNIQUE INDEX "Shelf_shareUuid_key" ON "Shelf"("shareUuid");

-- CreateIndex
CREATE UNIQUE INDEX "ShelfPack_stripeSessionId_key" ON "ShelfPack"("stripeSessionId");

-- CreateIndex
CREATE INDEX "ShelfPack_shelfId_idx" ON "ShelfPack"("shelfId");

-- CreateIndex
CREATE INDEX "ShelfBook_shelfId_idx" ON "ShelfBook"("shelfId");

-- CreateIndex
CREATE UNIQUE INDEX "ShelfBook_shelfId_bookId_key" ON "ShelfBook"("shelfId", "bookId");

-- CreateIndex
CREATE UNIQUE INDEX "ShareLink_uuid_key" ON "ShareLink"("uuid");

-- CreateIndex
CREATE INDEX "ShareLink_bookId_idx" ON "ShareLink"("bookId");

-- CreateIndex
CREATE UNIQUE INDEX "BookLike_bookId_visitorIdHash_key" ON "BookLike"("bookId", "visitorIdHash");

-- CreateIndex
CREATE INDEX "BookComment_bookId_createdAt_idx" ON "BookComment"("bookId", "createdAt");

-- CreateIndex
CREATE INDEX "RateLimitBucket_expiresAt_idx" ON "RateLimitBucket"("expiresAt");

-- Application invariants that Prisma's schema language cannot express.
CREATE UNIQUE INDEX "Payment_interviewId_pending_initial_key"
ON "Payment"("interviewId")
WHERE "status" = 'pending' AND "type" = 'initial';

CREATE UNIQUE INDEX "Payment_sourceBookId_pending_regenerate_key"
ON "Payment"("sourceBookId")
WHERE "status" = 'pending' AND "type" = 'regenerate';

CREATE UNIQUE INDEX "Book_interviewId_latest_key"
ON "Book"("interviewId")
WHERE "isLatest" = 1;

CREATE UNIQUE INDEX "ShareLink_bookId_public_key"
ON "ShareLink"("bookId")
WHERE "isPublic" = 1;

-- A failed CHECK in the last statement of a D1 batch aborts the entire batch.
-- Atomic helpers use a random row here to assert their final invariant, then
-- delete it before committing.
CREATE TABLE "AtomicGuard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ok" INTEGER NOT NULL CHECK ("ok" = 1)
);

-- Consuming a prepaid seat and creating its Payment must be one statement.
-- The BEFORE trigger's increment is rolled back automatically if either the
-- guard or the Payment INSERT fails (including a concurrent duplicate).
CREATE TRIGGER "Payment_claim_shelf_pack_seat"
BEFORE INSERT ON "Payment"
WHEN NEW."shelfPackId" IS NOT NULL
BEGIN
  UPDATE "ShelfPack"
  SET "seatsUsed" = "seatsUsed" + 1,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "id" = NEW."shelfPackId"
    AND "status" = 'paid'
    AND "seatsUsed" < "seatsTotal"
    AND "plan" = NEW."plan"
    AND "email" = NEW."email"
    AND NEW."amountYen" = 0
    AND NEW."type" = 'initial'
    AND "shelfId" = (
      SELECT "shelfId" FROM "Interview" WHERE "id" = NEW."interviewId"
    );
  SELECT CASE WHEN changes() <> 1
    THEN RAISE(ABORT, 'SHELF_PACK_UNAVAILABLE') END;
END;

-- Returning a prepaid seat and recording the refund are likewise inseparable.
CREATE TRIGGER "Payment_return_shelf_pack_seat"
AFTER UPDATE OF "status" ON "Payment"
WHEN OLD."status" = 'paid_generation_failed'
  AND NEW."status" = 'refunded'
  AND NEW."shelfPackId" IS NOT NULL
  AND NEW."amountYen" = 0
BEGIN
  UPDATE "ShelfPack"
  SET "seatsUsed" = "seatsUsed" - 1,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "id" = NEW."shelfPackId" AND "seatsUsed" > 0;
  SELECT CASE WHEN changes() <> 1
    THEN RAISE(ABORT, 'SHELF_PACK_SEAT_RETURN_FAILED') END;
END;
