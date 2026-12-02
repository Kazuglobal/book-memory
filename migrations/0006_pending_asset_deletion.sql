-- Persistent retry queue for private R2 asset deletions that failed after DB
-- references were already updated or removed (uploaded photo replace/revert or
-- post-book-delete sweep). Additive; safe alongside 0005_payment_refund_review.sql.
CREATE TABLE IF NOT EXISTS "PendingAssetDeletion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "PendingAssetDeletion_kind_target_key"
ON "PendingAssetDeletion"("kind", "target");

CREATE INDEX IF NOT EXISTS "PendingAssetDeletion_updatedAt_idx"
ON "PendingAssetDeletion"("updatedAt");
