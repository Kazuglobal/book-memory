CREATE TABLE "GeminiDailyQuota" (
  "dayId" INTEGER NOT NULL PRIMARY KEY,
  "used" INTEGER NOT NULL DEFAULT 0 CHECK ("used" >= 0),
  "updatedAt" TEXT NOT NULL
);

CREATE INDEX "GeminiDailyQuota_updatedAt_idx" ON "GeminiDailyQuota"("updatedAt");
