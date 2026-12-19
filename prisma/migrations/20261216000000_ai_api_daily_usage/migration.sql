-- Deduplicated JST-day aggregates; never store user identifiers or API content.
CREATE TABLE "AiApiDailyUsage" (
  "day" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "succeeded" INTEGER NOT NULL DEFAULT 0,
  "failed" INTEGER NOT NULL DEFAULT 0,
  "firstObservedAt" TEXT NOT NULL,
  PRIMARY KEY ("day", "provider", "model", "operation")
);
CREATE INDEX "AiApiDailyUsage_firstObservedAt_idx" ON "AiApiDailyUsage"("firstObservedAt");
CREATE INDEX "Book_createdAt_idx" ON "Book"("createdAt");
