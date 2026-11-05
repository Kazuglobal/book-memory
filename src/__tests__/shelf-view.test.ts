import { describe, expect, it } from "vitest";
import {
  countShelfParticipants,
  getEventCountdown,
  selectInProgressAuthorNames,
  toShelfParticipant,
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

describe("selectInProgressAuthorNames staleness (UX-09)", () => {
  const now = new Date("2026-10-27T00:00:00Z");
  const waiting = (name: string, updatedAt: string) => ({
    authorName: name,
    interviewStatus: "completed",
    latestBookId: null,
    latestBookStatus: null,
    lastActivityAt: new Date(updatedAt),
  });

  it("stops showing someone who left without a book for 14 days", () => {
    const names = selectInProgressAuthorNames(
      [waiting("最近の人", "2026-10-20T00:00:00Z"), waiting("放置した人", "2026-10-10T00:00:00Z")],
      [],
      { now, answerDeadline: null }
    );
    expect(names).toEqual(["最近の人"]);
  });

  it("stops showing people without a book three days after the answer deadline", () => {
    const names = selectInProgressAuthorNames(
      [waiting("最近の人", "2026-10-26T00:00:00Z")],
      [],
      { now, answerDeadline: new Date("2026-10-20T00:00:00Z") }
    );
    expect(names).toEqual([]);
  });

  it("keeps a book that is still being generated", () => {
    const names = selectInProgressAuthorNames(
      [
        {
          authorName: "生成中の人",
          interviewStatus: "completed",
          latestBookId: "book_1",
          latestBookStatus: "generating",
          lastActivityAt: new Date("2026-09-01T00:00:00Z"),
        },
      ],
      [],
      { now, answerDeadline: new Date("2026-10-01T00:00:00Z") }
    );
    expect(names).toEqual(["生成中の人"]);
  });
});

// Adversarial review (2026-10-27): answering adds InterviewTurn rows and never
// touches Interview.updatedAt, so judging by updatedAt alone retired people
// who were still answering, 14 days after they joined.
describe("toShelfParticipant: an answer counts as activity", () => {
  const now = new Date("2026-10-27T00:00:00Z");
  const joinedLongAgo = {
    authorName: "回答中の人",
    status: "active",
    updatedAt: new Date("2026-10-07T00:00:00Z"),
    books: [],
  };

  it("keeps someone who joined 20 days ago but answered yesterday", () => {
    const participant = toShelfParticipant({
      ...joinedLongAgo,
      turns: [{ createdAt: new Date("2026-10-26T00:00:00Z") }],
    });
    expect(selectInProgressAuthorNames([participant], [], { now, answerDeadline: null })).toEqual([
      "回答中の人",
    ]);
    expect(countShelfParticipants([participant], { now, answerDeadline: null })).toBe(1);
  });

  it("still retires someone whose last answer was more than 14 days ago", () => {
    const participant = toShelfParticipant({
      ...joinedLongAgo,
      turns: [{ createdAt: new Date("2026-10-08T00:00:00Z") }],
    });
    expect(selectInProgressAuthorNames([participant], [], { now, answerDeadline: null })).toEqual([]);
  });

  it("maps the latest book", () => {
    expect(
      toShelfParticipant({ ...joinedLongAgo, books: [{ id: "b1", status: "generating" }], turns: [] })
    ).toMatchObject({ latestBookId: "b1", latestBookStatus: "generating", interviewStatus: "active" });
  });
});

describe("countShelfParticipants (UX-09)", () => {
  const now = new Date("2026-10-27T00:00:00Z");
  const person = (name: string | null, updatedAt: string, latestBookId: string | null = null) => ({
    authorName: name,
    interviewStatus: "completed",
    latestBookId,
    latestBookStatus: latestBookId ? "completed" : null,
    lastActivityAt: new Date(updatedAt),
  });

  it("counts every named interview (two people may share a name)", () => {
    expect(
      countShelfParticipants(
        [person("山田", "2026-10-20T00:00:00Z", "b1"), person("山田", "2026-10-21T00:00:00Z", "b2")],
        { now, answerDeadline: null }
      )
    ).toBe(2);
  });

  it("stops counting someone who left without a book, so the count can settle", () => {
    expect(
      countShelfParticipants(
        [person("最近の人", "2026-10-25T00:00:00Z"), person("放置した人", "2026-09-01T00:00:00Z"), person("  ", "2026-10-25T00:00:00Z")],
        { now, answerDeadline: null }
      )
    ).toBe(1);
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
