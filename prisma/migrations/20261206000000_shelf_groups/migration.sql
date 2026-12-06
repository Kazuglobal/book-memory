-- Optional class/group tabs on a shelf (e.g. "3年A組", "3年B組") and the
-- participant's selected group on Interview. Additive and backwards-compatible.
ALTER TABLE "Shelf" ADD COLUMN "groupsJson" TEXT;
ALTER TABLE "Interview" ADD COLUMN "groupName" TEXT;
