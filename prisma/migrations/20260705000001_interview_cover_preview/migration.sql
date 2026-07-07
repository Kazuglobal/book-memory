-- 施策3: 決済前の表紙無料プレビュー（1インタビューにつき1回）
ALTER TABLE "Interview" ADD COLUMN "previewImage" BYTEA;
ALTER TABLE "Interview" ADD COLUMN "previewStyle" TEXT;
ALTER TABLE "Interview" ADD COLUMN "previewGeneratedAt" TIMESTAMP(3);
