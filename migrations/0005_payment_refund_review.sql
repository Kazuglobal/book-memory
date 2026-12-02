-- RR3-05: Persist refund-review state on Payment so deleting a partial Book
-- never drops a held payment from the review queue, and manually resolved
-- (including denied) reviews do not loop alerts forever. Additive.
ALTER TABLE "Payment" ADD COLUMN "refundReviewStatus" TEXT NOT NULL DEFAULT 'none';
CREATE INDEX "Payment_refundReviewStatus_status_idx" ON "Payment"("refundReviewStatus", "status");
