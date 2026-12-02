import { describe, it, expect } from "vitest";
import {
  isValidPricingPlan,
  isValidCheckoutPlan,
  isValidCustomPageCount,
  isValidBookPageCount,
  isValidPaymentType,
} from "@/lib/validation";
import { CUSTOM_PLAN_CONFIG } from "@/lib/constants";

describe("isValidPricingPlan", () => {
  it("accepts fixed plan keys", () => {
    expect(isValidPricingPlan("light")).toBe(true);
    expect(isValidPricingPlan("standard")).toBe(true);
    expect(isValidPricingPlan("premium")).toBe(true);
  });

  it("rejects custom", () => {
    expect(isValidPricingPlan("custom")).toBe(false);
  });

  it("rejects unknown plans", () => {
    expect(isValidPricingPlan("ultra")).toBe(false);
    expect(isValidPricingPlan("")).toBe(false);
  });
});

describe("isValidCheckoutPlan", () => {
  it("accepts fixed plans", () => {
    expect(isValidCheckoutPlan("light")).toBe(true);
    expect(isValidCheckoutPlan("standard")).toBe(true);
    expect(isValidCheckoutPlan("premium")).toBe(true);
  });

  it("accepts custom", () => {
    expect(isValidCheckoutPlan("custom")).toBe(true);
  });

  it("rejects unknown plans", () => {
    expect(isValidCheckoutPlan("ultra")).toBe(false);
    expect(isValidCheckoutPlan("")).toBe(false);
  });
});

describe("isValidCustomPageCount", () => {
  const { minPages, maxPages } = CUSTOM_PLAN_CONFIG;

  it("accepts min boundary", () => {
    expect(isValidCustomPageCount(minPages)).toBe(true);
  });

  it("accepts max boundary", () => {
    expect(isValidCustomPageCount(maxPages)).toBe(true);
  });

  it("accepts value in range", () => {
    expect(isValidCustomPageCount(20)).toBe(true);
  });

  it("rejects below min", () => {
    expect(isValidCustomPageCount(minPages - 1)).toBe(false);
  });

  it("rejects above max", () => {
    expect(isValidCustomPageCount(maxPages + 1)).toBe(false);
  });

  it("rejects non-integer", () => {
    expect(isValidCustomPageCount(10.5)).toBe(false);
  });

  it("rejects undefined", () => {
    expect(isValidCustomPageCount(undefined)).toBe(false);
  });

  it("rejects null", () => {
    expect(isValidCustomPageCount(null)).toBe(false);
  });

  it("rejects string", () => {
    expect(isValidCustomPageCount("10")).toBe(false);
  });
});

describe("isValidBookPageCount", () => {
  it("accepts free mini-book and fixed-price plan page counts", () => {
    expect(isValidBookPageCount(2)).toBe(true);
    expect(isValidBookPageCount(6)).toBe(true);
    expect(isValidBookPageCount(10)).toBe(true);
    expect(isValidBookPageCount(16)).toBe(true);
  });

  it("accepts custom page counts and rejects unsupported values", () => {
    expect(isValidBookPageCount(17)).toBe(true);
    expect(isValidBookPageCount(30)).toBe(true);
    expect(isValidBookPageCount(5)).toBe(false);
    expect(isValidBookPageCount(31)).toBe(false);
  });
});

describe("isValidPaymentType", () => {
  it("accepts initial", () => {
    expect(isValidPaymentType("initial")).toBe(true);
  });

  it("accepts regenerate", () => {
    expect(isValidPaymentType("regenerate")).toBe(true);
  });

  it("rejects unknown string", () => {
    expect(isValidPaymentType("unknown")).toBe(false);
  });

  it("rejects null", () => {
    expect(isValidPaymentType(null)).toBe(false);
  });

  it("rejects undefined", () => {
    expect(isValidPaymentType(undefined)).toBe(false);
  });

  it("rejects empty string", () => {
    expect(isValidPaymentType("")).toBe(false);
  });
});
