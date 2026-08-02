import { describe, expect, it } from "vitest";
import {
  buildShelfInviteMessage,
  buildShelfReminderMessage,
  formatShelfEventDate,
} from "@/lib/shelfMessages";

describe("formatShelfEventDate", () => {
  it("formats an ISO date as a Japanese month/day label", () => {
    expect(formatShelfEventDate("2026-08-15T00:00:00.000Z")).toBe("8月15日");
  });

  it("returns null for null or invalid input", () => {
    expect(formatShelfEventDate(null)).toBeNull();
    expect(formatShelfEventDate("not-a-date")).toBeNull();
  });

  it("formats an ISO date as an en-US month/day label when locale is en", () => {
    expect(formatShelfEventDate("2026-08-15T00:00:00.000Z", "en")).toBe(
      "August 15"
    );
  });

  it("returns null for null or invalid input when locale is en", () => {
    expect(formatShelfEventDate(null, "en")).toBeNull();
    expect(formatShelfEventDate("not-a-date", "en")).toBeNull();
  });
});

describe("buildShelfInviteMessage", () => {
  const base = {
    shelfName: "35期 同窓会",
    joinUrl: "https://example.com/join/token-1",
    shareUrl: "https://example.com/shelf/uuid-1",
  };

  it("includes shelf name, both URLs, and the kinkyo pitch", () => {
    const message = buildShelfInviteMessage({ ...base, eventDate: null });

    expect(message).toContain("35期 同窓会");
    expect(message).toContain("https://example.com/join/token-1");
    expect(message).toContain("https://example.com/shelf/uuid-1");
    expect(message).toContain("今");
    expect(message).toContain("5問");
    expect(message).toContain("約3分");
  });

  it("mentions the event date when one is set", () => {
    const message = buildShelfInviteMessage({
      ...base,
      eventDate: "2026-08-15T00:00:00.000Z",
    });

    expect(message).toContain("8月15日");
  });

  it("omits the date phrasing when no event date is set", () => {
    const message = buildShelfInviteMessage({ ...base, eventDate: null });

    expect(message).not.toContain("月");
  });

  it("mentions the answer deadline when one is set", () => {
    const message = buildShelfInviteMessage({
      ...base,
      eventDate: null,
      answerDeadline: "2026-08-10T00:00:00.000Z",
    });

    expect(message).toContain("8月10日");
    expect(message).toContain("締切");
  });
});

describe("buildShelfReminderMessage", () => {
  const base = {
    shelfName: "35期 同窓会",
    joinUrl: "https://example.com/join/token-1",
    participantCount: 12,
    completedCount: 8,
  };

  it("includes shelf name, progress numbers, and the join URL", () => {
    const message = buildShelfReminderMessage({
      ...base,
      eventDate: null,
      answerDeadline: null,
    });

    expect(message).toContain("35期 同窓会");
    expect(message).toContain("12人");
    expect(message).toContain("8冊");
    expect(message).toContain("https://example.com/join/token-1");
  });

  it("leads with the answer deadline when one is set", () => {
    const message = buildShelfReminderMessage({
      ...base,
      eventDate: "2026-08-15T00:00:00.000Z",
      answerDeadline: "2026-08-10T00:00:00.000Z",
    });

    expect(message).toContain("8月10日");
    expect(message).toContain("締切");
  });

  it("falls back to the event date when no deadline is set", () => {
    const message = buildShelfReminderMessage({
      ...base,
      eventDate: "2026-08-15T00:00:00.000Z",
      answerDeadline: null,
    });

    expect(message).toContain("8月15日");
  });

  it("skips the progress line when there are no participants yet", () => {
    const message = buildShelfReminderMessage({
      ...base,
      participantCount: 0,
      completedCount: 0,
      eventDate: null,
      answerDeadline: null,
    });

    expect(message).not.toContain("0人");
  });
});

describe("buildShelfInviteMessage (en)", () => {
  const base = {
    shelfName: "Class of 2005 Reunion",
    joinUrl: "https://example.com/join/token-1",
    shareUrl: "https://example.com/shelf/uuid-1",
  };

  it("builds an English message with shelf name, both URLs, and the pitch", () => {
    const message = buildShelfInviteMessage({ ...base, eventDate: null }, "en");

    expect(message).toContain("[Class of 2005 Reunion]");
    expect(message).toContain("Long time no see!");
    expect(message).toContain("https://example.com/join/token-1");
    expect(message).toContain("https://example.com/shelf/uuid-1");
    expect(message).toContain("5 questions");
    expect(message).toContain("about 3 minutes");
    expect(message).toContain("memory book");
    expect(message).toContain("📖");
    expect(message).not.toContain("ひさしぶり");
  });

  it("mentions the event date in en-US format when one is set", () => {
    const message = buildShelfInviteMessage(
      { ...base, eventDate: "2026-08-15T00:00:00.000Z" },
      "en"
    );

    expect(message).toContain("August 15");
  });

  it("mentions the answer deadline in en-US format when one is set", () => {
    const message = buildShelfInviteMessage(
      { ...base, eventDate: null, answerDeadline: "2026-08-10T00:00:00.000Z" },
      "en"
    );

    expect(message).toContain("Answers are due by August 10.");
  });

  it("keeps the same line structure as the Japanese message", () => {
    const jaLines = buildShelfInviteMessage({
      ...base,
      eventDate: "2026-08-15T00:00:00.000Z",
      answerDeadline: "2026-08-10T00:00:00.000Z",
    }).split("\n");
    const enLines = buildShelfInviteMessage(
      {
        ...base,
        eventDate: "2026-08-15T00:00:00.000Z",
        answerDeadline: "2026-08-10T00:00:00.000Z",
      },
      "en"
    ).split("\n");

    expect(enLines).toHaveLength(jaLines.length);
    expect(enLines.filter((line) => line === "")).toHaveLength(
      jaLines.filter((line) => line === "").length
    );
  });
});

describe("buildShelfReminderMessage (en)", () => {
  const base = {
    shelfName: "Class of 2005 Reunion",
    joinUrl: "https://example.com/join/token-1",
    participantCount: 12,
    completedCount: 8,
  };

  it("includes shelf name, progress numbers, and the join URL", () => {
    const message = buildShelfReminderMessage(
      { ...base, eventDate: null, answerDeadline: null },
      "en"
    );

    expect(message).toContain("[Class of 2005 Reunion]");
    expect(message).toContain("🔔");
    expect(message).toContain("12 people");
    expect(message).toContain("8 memory books");
    expect(message).toContain("https://example.com/join/token-1");
    expect(message).not.toContain("リマインド");
  });

  it("leads with the answer deadline when one is set", () => {
    const message = buildShelfReminderMessage(
      {
        ...base,
        eventDate: "2026-08-15T00:00:00.000Z",
        answerDeadline: "2026-08-10T00:00:00.000Z",
      },
      "en"
    );

    expect(message).toContain("Answers are due by August 10");
  });

  it("falls back to the event date when no deadline is set", () => {
    const message = buildShelfReminderMessage(
      {
        ...base,
        eventDate: "2026-08-15T00:00:00.000Z",
        answerDeadline: null,
      },
      "en"
    );

    expect(message).toContain("August 15");
  });

  it("skips the progress line when there are no participants yet", () => {
    const message = buildShelfReminderMessage(
      {
        ...base,
        participantCount: 0,
        completedCount: 0,
        eventDate: null,
        answerDeadline: null,
      },
      "en"
    );

    expect(message).not.toContain("0 people");
  });
});
