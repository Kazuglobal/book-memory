import { describe, it, expect } from "vitest";
import { INTERVIEW_MIN_TURNS, INTERVIEW_MAX_TURNS } from "@/lib/constants";

/**
 * Interview flow logic tests.
 * These test the pure logic functions that will be extracted for interview management.
 */

describe("Interview completion logic", () => {
  // Helper: determine if manual completion is allowed
  function canManuallyComplete(answerCount: number): boolean {
    return answerCount >= INTERVIEW_MIN_TURNS;
  }

  // Helper: determine if auto-completion triggers
  function shouldAutoComplete(answerCount: number): boolean {
    return answerCount >= INTERVIEW_MAX_TURNS;
  }

  // Helper: recommend a plan based on answer count
  function recommendPlan(answerCount: number): "light" | "standard" | "premium" {
    if (answerCount <= 4) return "light";
    if (answerCount <= 7) return "standard";
    return "premium";
  }

  describe("canManuallyComplete", () => {
    it("should NOT allow completion with 0 answers", () => {
      expect(canManuallyComplete(0)).toBe(false);
    });

    it("should NOT allow completion with 2 answers", () => {
      expect(canManuallyComplete(2)).toBe(false);
    });

    it("should allow completion with 3 answers (MIN_TURNS)", () => {
      expect(canManuallyComplete(3)).toBe(true);
    });

    it("should allow completion with 5 answers", () => {
      expect(canManuallyComplete(5)).toBe(true);
    });

    it("should allow completion with 10 answers", () => {
      expect(canManuallyComplete(10)).toBe(true);
    });
  });

  describe("shouldAutoComplete", () => {
    it("should NOT auto-complete at 9 answers", () => {
      expect(shouldAutoComplete(9)).toBe(false);
    });

    it("should auto-complete at 10 answers (MAX_TURNS)", () => {
      expect(shouldAutoComplete(10)).toBe(true);
    });

    it("should auto-complete beyond MAX_TURNS", () => {
      expect(shouldAutoComplete(11)).toBe(true);
    });
  });

  describe("recommendPlan", () => {
    it("should recommend light for 3 answers", () => {
      expect(recommendPlan(3)).toBe("light");
    });

    it("should recommend light for 4 answers", () => {
      expect(recommendPlan(4)).toBe("light");
    });

    it("should recommend standard for 5 answers", () => {
      expect(recommendPlan(5)).toBe("standard");
    });

    it("should recommend standard for 7 answers", () => {
      expect(recommendPlan(7)).toBe("standard");
    });

    it("should recommend premium for 8 answers", () => {
      expect(recommendPlan(8)).toBe("premium");
    });

    it("should recommend premium for 10 answers", () => {
      expect(recommendPlan(10)).toBe("premium");
    });
  });
});

describe("Progress bar calculation", () => {
  // Helper: calculate progress percentage
  function calculateProgress(answerCount: number): number {
    return Math.min(answerCount / INTERVIEW_MAX_TURNS, 1);
  }

  // Helper: get progress segments (for visual bar)
  function getProgressSegments(answerCount: number): { filled: number; total: number } {
    return {
      filled: Math.min(answerCount, INTERVIEW_MAX_TURNS),
      total: INTERVIEW_MAX_TURNS,
    };
  }

  it("should be 0% with 0 answers", () => {
    expect(calculateProgress(0)).toBe(0);
  });

  it("should be 30% with 3 answers", () => {
    expect(calculateProgress(3)).toBe(0.3);
  });

  it("should be 100% with 10 answers", () => {
    expect(calculateProgress(10)).toBe(1);
  });

  it("should cap at 100% beyond 10", () => {
    expect(calculateProgress(12)).toBe(1);
  });

  it("segments should show 5/10 with 5 answers", () => {
    const seg = getProgressSegments(5);
    expect(seg.filled).toBe(5);
    expect(seg.total).toBe(10);
  });
});
