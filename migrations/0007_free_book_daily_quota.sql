-- Separate daily cap for free 2-page books (default 300/day in production) so
-- free traffic spikes never exhaust the paid GEMINI_DAILY_CALL_LIMIT budget.
CREATE TABLE IF NOT EXISTS "FreeBookDailyQuota" (
  "dayId" INTEGER NOT NULL PRIMARY KEY,
  "used" INTEGER NOT NULL DEFAULT 0 CHECK ("used" >= 0),
  "updatedAt" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "FreeBookDailyQuota_updatedAt_idx"
ON "FreeBookDailyQuota"("updatedAt");
