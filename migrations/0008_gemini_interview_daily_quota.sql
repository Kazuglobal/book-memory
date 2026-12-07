-- Interview question attempts use their own quota, separate from paid generation.
CREATE TABLE "GeminiInterviewDailyQuota" (
  "dayId" INTEGER NOT NULL PRIMARY KEY,
  "used" INTEGER NOT NULL DEFAULT 0 CHECK ("used" >= 0),
  "updatedAt" TEXT NOT NULL
);
