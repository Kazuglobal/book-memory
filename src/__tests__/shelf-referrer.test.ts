// 共有ページの「本棚へもどる」は、本棚のページから来た人にだけ出す（棚 URL は参加リンクを
// 載せるので、API は棚を持ち主と幹事にしか教えない。AR-001）。来た所は document.referrer で知る。
import { describe, expect, it } from "vitest";
import { shelfPathFromReferrer } from "@/lib/shelfReferrer";

const ORIGIN = "https://omoidana.com";
const SHELF_UUID = "660e8400-e29b-41d4-a716-446655440000";

describe("shelfPathFromReferrer", () => {
  it.each([
    [`${ORIGIN}/shelf/${SHELF_UUID}`],
    [`${ORIGIN}/shelf/${SHELF_UUID}/`],
    [`${ORIGIN}/shelf/${SHELF_UUID}?from=line#top`],
  ])("returns the shelf path for %s", (referrer) => {
    expect(shelfPathFromReferrer(referrer, ORIGIN)).toBe(`/shelf/${SHELF_UUID}`);
  });

  it.each([
    ["no referrer", ""],
    ["not a URL", "shelf"],
    ["another site", `https://example.com/shelf/${SHELF_UUID}`],
    ["the same host over http", `http://omoidana.com/shelf/${SHELF_UUID}`],
    ["the site's origin only (a cross-site referrer is cut to this)", `${ORIGIN}/`],
    ["the new-shelf page", `${ORIGIN}/shelf/new`],
    ["a deeper path", `${ORIGIN}/shelf/${SHELF_UUID}/edit`],
    ["a share page", `${ORIGIN}/share/${SHELF_UUID}`],
    ["a join page", `${ORIGIN}/join/${SHELF_UUID}`],
    ["an encoded traversal", `${ORIGIN}/shelf/..%2F..%2Flibrary`],
  ])("returns null for %s", (_label, referrer) => {
    expect(shelfPathFromReferrer(referrer, ORIGIN)).toBeNull();
  });
});
