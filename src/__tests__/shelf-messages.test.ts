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
