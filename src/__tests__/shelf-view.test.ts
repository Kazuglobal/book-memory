import { describe, expect, it } from "vitest";
import {
  getEventCountdown,
  selectInProgressAuthorNames,
} from "@/lib/shelfView";

describe("getEventCountdown", () => {
  it("counts remaining days to the event in JST", () => {
    const countdown = getEventCountdown(
      new Date("2026-08-15T00:00:00.000Z"),
      // 2026-08-03 21:00 JST
      new Date("2026-08-03T12:00:00.000Z")
    );
    expect(countdown).toEqual({ kind: "upcoming", daysLeft: 12 });
  });

  it("returns today when the event date matches the current JST date", () => {
    // 2026-08-15 08:00 JST
    const countdown = getEventCountdown(
      new Date("2026-08-15T00:00:00.000Z"),
      new Date("2026-08-14T23:00:00.000Z")
    );
    expect(countdown).toEqual({ kind: "today" });
  });

  it("crosses the JST date boundary correctly", () => {
    // 2026-08-15 00:30 JST is still 2026-08-14 15:30 UTC
    const countdown = getEventCountdown(
      new Date("2026-08-15T00:00:00.000Z"),
      new Date("2026-08-14T15:30:00.000Z")
    );
    expect(countdown).toEqual({ kind: "today" });
  });

  it("returns past for events before today", () => {
    const countdown = getEventCountdown(
      new Date("2026-08-15T00:00:00.000Z"),
      new Date("2026-08-20T12:00:00.000Z")
    );
    expect(countdown).toEqual({ kind: "past" });
  });
});

describe("selectInProgressAuthorNames", () => {
  it("lists participants whose books are not yet visible on the shelf", () => {
    const names = selectInProgressAuthorNames(
      [
        {
          authorName: "山田太郎",
          interviewStatus: "completed",
          latestBookId: "book_visible",
          latestBookStatus: "completed",
        },
        {
          authorName: "佐藤花子",
          interviewStatus: "completed",
          latestBookId: "book_generating",
          latestBookStatus: "generating",
        },
        {
          authorName: "鈴木一郎",
          interviewStatus: "active",
          latestBookId: null,
          latestBookStatus: null,
        },
      ],
      ["book_visible"]
    );
    expect(names).toEqual(["佐藤花子", "鈴木一郎"]);
  });

  it("ignores participants without a display name and deduplicates names", () => {
    const names = selectInProgressAuthorNames(
      [
        {
          authorName: null,
          interviewStatus: "active",
          latestBookId: null,
          latestBookStatus: null,
        },
        {
          authorName: "  ",
          interviewStatus: "active",
          latestBookId: null,
          latestBookStatus: null,
        },
        {
          authorName: "佐藤花子",
          interviewStatus: "active",
          latestBookId: null,
          latestBookStatus: null,
        },
        {
          authorName: "佐藤花子",
          interviewStatus: "completed",
          latestBookId: "book_retry",
          latestBookStatus: "generating",
        },
      ],
      []
    );
    expect(names).toEqual(["佐藤花子"]);
  });

  it("excludes abandoned interviews and books that are no longer generating", () => {
    const names = selectInProgressAuthorNames(
      [
        {
          authorName: "生成中",
          interviewStatus: "completed",
          latestBookId: "book_generating",
          latestBookStatus: "generating",
        },
        {
          authorName: "生成失敗",
          interviewStatus: "completed",
          latestBookId: "book_failed",
          latestBookStatus: "failed",
        },
        {
          authorName: "非公開",
          interviewStatus: "completed",
          latestBookId: "book_private",
          latestBookStatus: "completed",
        },
        {
          authorName: "本棚から削除",
          interviewStatus: "completed",
          latestBookId: "book_removed",
          latestBookStatus: "partial",
        },
        {
          authorName: "中断",
          interviewStatus: "abandoned",
          latestBookId: null,
          latestBookStatus: null,
        },
      ],
      []
    );

    expect(names).toEqual(["生成中"]);
  });
});
