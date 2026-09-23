-- Review 2026-09-02 I-3 / I-1: dedicated generation-queue liveness columns.
-- Additive and nullable; existing rows keep NULL (treated as "no heartbeat yet").
ALTER TABLE "Book" ADD COLUMN "generationHeartbeatAt" DATETIME;
ALTER TABLE "Book" ADD COLUMN "generationRequeuedAt" DATETIME;

CREATE INDEX "Book_status_generationHeartbeatAt_idx" ON "Book"("status", "generationHeartbeatAt");
CREATE INDEX "Book_generationHeartbeatAt_idx" ON "Book"("generationHeartbeatAt");
