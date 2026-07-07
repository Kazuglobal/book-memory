-- 施策5: 幹事まとめ払い（人数パック）
CREATE TABLE "ShelfPack" (
    "id" TEXT NOT NULL,
    "shelfId" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "seatsTotal" INTEGER NOT NULL,
    "seatsUsed" INTEGER NOT NULL DEFAULT 0,
    "amountYen" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "stripeSessionId" TEXT NOT NULL,
    "stripePaymentIntent" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShelfPack_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShelfPack_stripeSessionId_key" ON "ShelfPack"("stripeSessionId");
CREATE INDEX "ShelfPack_shelfId_idx" ON "ShelfPack"("shelfId");

ALTER TABLE "ShelfPack" ADD CONSTRAINT "ShelfPack_shelfId_fkey"
    FOREIGN KEY ("shelfId") REFERENCES "Shelf"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payment" ADD COLUMN "shelfPackId" TEXT;

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_shelfPackId_fkey"
    FOREIGN KEY ("shelfPackId") REFERENCES "ShelfPack"("id") ON DELETE SET NULL ON UPDATE CASCADE;
