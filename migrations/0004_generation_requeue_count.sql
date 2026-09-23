-- Review 2026-09-02 I-1 follow-up: cap total re-enqueues per book so a book
-- that kills the Worker (dead-lettered, never forceFailure'd) is eventually
-- failed + refunded instead of being re-enqueued forever. Additive.
ALTER TABLE "Book" ADD COLUMN "generationRequeueCount" INTEGER NOT NULL DEFAULT 0;
