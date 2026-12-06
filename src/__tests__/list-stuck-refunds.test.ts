import { describe, expect, it } from "vitest";
import {
  STUCK_REFUND_SELECT,
  STUCK_REFUND_WHERE,
  classifyStuckRefunds,
} from "../../scripts/list-stuck-refunds.mjs";

describe("scripts/list-stuck-refunds.mjs (RR3-05 / RR-06)", () => {
  it("selects shelfPackId and refundReviewStatus and queries held reviews while excluding resolved books", () => {
    expect(STUCK_REFUND_SELECT).toMatchObject({
      shelfPackId: true,
      refundReviewStatus: true,
    });
    expect(STUCK_REFUND_WHERE).toEqual({
      OR: [
        { status: "paid_generation_failed" },
        { status: "paid", plan: { not: "free" }, refundReviewStatus: "required" },
        {
          status: "paid",
          plan: { not: "free" },
          refundReviewStatus: { not: "resolved" },
          book: {
            is: {
              status: { in: ["partial", "failed"] },
              pages: { some: { imageStatus: { in: ["failed", "pending"] } } },
            },
          },
        },
      ],
    });
  });

  it("classifies ¥0 shelf-pack paid_generation_failed rows as autoRetryable rather than manual", () => {
    const rows = [
      {
        id: "pay_seat",
        status: "paid_generation_failed",
        amountYen: 0,
        shelfPackId: "pack_1",
        stripePaymentIntent: null,
      },
      {
        id: "pay_card_pi",
        status: "paid_generation_failed",
        amountYen: 1980,
        shelfPackId: null,
        stripePaymentIntent: "pi_123",
      },
      {
        id: "pay_card_no_pi",
        status: "paid_generation_failed",
        amountYen: 1980,
        shelfPackId: null,
        stripePaymentIntent: null,
      },
      {
        id: "pay_review",
        status: "paid",
        amountYen: 1980,
        shelfPackId: null,
        stripePaymentIntent: "pi_456",
      },
    ];

    const { manual, autoRetry } = classifyStuckRefunds(rows);
    expect(autoRetry.map((r: { id: string }) => r.id)).toEqual(["pay_seat", "pay_card_pi"]);
    expect(manual.map((r: { id: string }) => r.id)).toEqual(["pay_card_no_pi", "pay_review"]);
  });

  // A free mini-book caught mid-failure took no payment: there is nothing to refund
  // in Stripe. The daily sweep moves it to "failed" (refund.ts, same condition).
  it("keeps free mini-books out of the manual refund list", () => {
    const rows = [
      {
        id: "pay_free",
        status: "paid_generation_failed",
        plan: "free",
        amountYen: 0,
        shelfPackId: null,
        stripePaymentIntent: null,
      },
      {
        id: "pay_card_no_pi",
        status: "paid_generation_failed",
        plan: "light",
        amountYen: 1980,
        shelfPackId: null,
        stripePaymentIntent: null,
      },
      {
        // Only the exact no-charge shape counts as free: a "free" row with a charge is still a refund.
        id: "pay_free_charged",
        status: "paid_generation_failed",
        plan: "free",
        amountYen: 1980,
        shelfPackId: null,
        stripePaymentIntent: null,
      },
    ];

    const { manual, autoRetry, freeNoCharge } = classifyStuckRefunds(rows);
    expect(freeNoCharge.map((r: { id: string }) => r.id)).toEqual(["pay_free"]);
    expect(manual.map((r: { id: string }) => r.id)).toEqual(["pay_card_no_pi", "pay_free_charged"]);
    expect(autoRetry).toEqual([]);
  });
});
