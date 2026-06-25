-- Prevent duplicate in-flight (pending) payments created by concurrent checkout
-- requests (e.g. a double-clicked "Pay" button). These partial unique indexes are
-- the database-level backstop for the application-level `findFirst` guard in
-- src/app/api/checkout/route.ts, which has a TOCTOU race window.

-- Step 1: collapse any pre-existing duplicate pending rows so the unique indexes
-- can be created. Keep the most recently created pending payment per key and mark
-- the older duplicates as failed (they were never completed into a book).
WITH ranked_initial AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "interviewId"
      ORDER BY "createdAt" DESC, "id" DESC
    ) AS rn
  FROM "Payment"
  WHERE "status" = 'pending' AND "type" = 'initial'
)
UPDATE "Payment"
SET "status" = 'failed'
WHERE "id" IN (SELECT "id" FROM ranked_initial WHERE rn > 1);

WITH ranked_regenerate AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "sourceBookId"
      ORDER BY "createdAt" DESC, "id" DESC
    ) AS rn
  FROM "Payment"
  WHERE "status" = 'pending' AND "type" = 'regenerate' AND "sourceBookId" IS NOT NULL
)
UPDATE "Payment"
SET "status" = 'failed'
WHERE "id" IN (SELECT "id" FROM ranked_regenerate WHERE rn > 1);

-- Step 2: enforce at most one pending payment per interview (initial) and per
-- source book (regenerate). Partial indexes scope uniqueness to the in-flight
-- window only, so historical paid/failed/refunded rows are unaffected.
CREATE UNIQUE INDEX "Payment_interviewId_pending_initial_key"
  ON "Payment" ("interviewId")
  WHERE "status" = 'pending' AND "type" = 'initial';

CREATE UNIQUE INDEX "Payment_sourceBookId_pending_regenerate_key"
  ON "Payment" ("sourceBookId")
  WHERE "status" = 'pending' AND "type" = 'regenerate' AND "sourceBookId" IS NOT NULL;
