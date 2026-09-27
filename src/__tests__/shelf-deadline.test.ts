import { describe, expect, it } from "vitest";
import { isAnswerDeadlinePassed } from "@/lib/shelfDeadline";

const deadline = new Date("2026-10-10T00:00:00.000Z"); // 期限日 10/10

describe("isAnswerDeadlinePassed (F-5)", () => {
  it("is false without a deadline", () => {
    expect(isAnswerDeadlinePassed(null)).toBe(false);
    expect(isAnswerDeadlinePassed(undefined)).toBe(false);
    expect(isAnswerDeadlinePassed(new Date("invalid"))).toBe(false);
  });

  it("treats the whole deadline day in Japan as within the deadline", () => {
    // 10/10 23:59 JST = 10/10 14:59 UTC
    expect(isAnswerDeadlinePassed(deadline, new Date("2026-10-10T14:59:59.000Z"))).toBe(false);
    // 10/10 00:00 JST = 10/09 15:00 UTC
    expect(isAnswerDeadlinePassed(deadline, new Date("2026-10-09T15:00:00.000Z"))).toBe(false);
  });

  it("is passed from the next day in Japan", () => {
    // 10/11 00:00 JST = 10/10 15:00 UTC
    expect(isAnswerDeadlinePassed(deadline, new Date("2026-10-10T15:00:00.000Z"))).toBe(true);
    expect(isAnswerDeadlinePassed(deadline, new Date("2026-11-01T00:00:00.000Z"))).toBe(true);
  });
});
