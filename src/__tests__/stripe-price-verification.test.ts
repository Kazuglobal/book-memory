import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRICING_PLANS } from "@/lib/constants";
import {
  FIXED_STRIPE_PRICES,
  readStripePriceConfig,
  verifyStripePrices,
} from "../../scripts/lib/stripe-price-verification.mjs";

const mocks = vi.hoisted(() => ({ retrieve: vi.fn() }));

vi.mock("stripe", () => ({
  default: class {
    prices = { retrieve: mocks.retrieve };
  },
}));

const productionEnv = {
  STRIPE_SECRET_KEY: "rk_live_example",
  STRIPE_PRICE_LIGHT: "price_example_light",
  STRIPE_PRICE_STANDARD: "price_example_standard",
  STRIPE_PRICE_PREMIUM: "price_example_premium",
};

const livePrice = {
  active: true,
  livemode: true,
  currency: "jpy",
  unit_amount: PRICING_PLANS.light.priceYen,
  type: "one_time",
  tax_behavior: "inclusive",
};

describe("Stripe price release verification", () => {
  beforeEach(() => {
    mocks.retrieve.mockReset();
  });

  it("checks all three production Price IDs against the actual plan amounts", async () => {
    expect(Object.fromEntries(
      Object.entries(FIXED_STRIPE_PRICES).map(([plan, price]) => [plan, price.amount])
    )).toEqual(Object.fromEntries(
      Object.entries(PRICING_PLANS).map(([plan, config]) => [plan, config.priceYen])
    ));

    mocks.retrieve
      .mockResolvedValueOnce(livePrice)
      .mockResolvedValueOnce({ ...livePrice, unit_amount: PRICING_PLANS.standard.priceYen })
      .mockResolvedValueOnce({ ...livePrice, unit_amount: PRICING_PLANS.premium.priceYen });

    await expect(verifyStripePrices(readStripePriceConfig(productionEnv, "live"))).resolves.toBeUndefined();
    expect(mocks.retrieve.mock.calls).toEqual([
      [productionEnv.STRIPE_PRICE_LIGHT],
      [productionEnv.STRIPE_PRICE_STANDARD],
      [productionEnv.STRIPE_PRICE_PREMIUM],
    ]);
  });

  it("rejects missing or test configuration before requesting any live prices", () => {
    expect(() => readStripePriceConfig({}, "live")).toThrow("STRIPE_SECRET_KEY");
    expect(() => readStripePriceConfig({
      ...productionEnv,
      STRIPE_SECRET_KEY: "rk_test_example",
    }, "live")).toThrow("live-mode");
    expect(() => readStripePriceConfig({ ...productionEnv, STRIPE_PRICE_STANDARD: "" }, "live")).toThrow("STRIPE_PRICE_STANDARD");
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });

  it.each([
    { active: false },
    { livemode: false },
    { currency: "usd" },
    { unit_amount: 1280 },
    { type: "recurring" },
  ])("fails preflight for an incompatible Price (%j)", async (override) => {
    mocks.retrieve.mockResolvedValueOnce({ ...livePrice, ...override });
    await expect(verifyStripePrices(readStripePriceConfig(productionEnv, "live"))).rejects.toThrow("STRIPE_PRICE_LIGHT");
  });

  it("requires inclusive pricing when automatic tax is enabled", async () => {
    mocks.retrieve.mockResolvedValueOnce({ ...livePrice, tax_behavior: "exclusive" });
    await expect(verifyStripePrices(readStripePriceConfig(productionEnv, "live"), {
      requireInclusiveTax: true,
    })).rejects.toThrow("inclusive tax behavior");
  });

  it("reports the affected variable without returning provider error details", async () => {
    mocks.retrieve.mockRejectedValueOnce(new Error("unexpected provider detail"));
    await expect(verifyStripePrices(readStripePriceConfig(productionEnv, "live")))
      .rejects.toThrow("Could not retrieve STRIPE_PRICE_LIGHT from Stripe using the configured live-mode key");
  });
});
