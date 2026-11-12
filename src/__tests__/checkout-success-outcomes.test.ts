// @vitest-environment happy-dom
// SUX-03: three answers of /api/checkout/verify all ended on one screen that
// said "payment complete, the book is taking a while — wait or reload":
//  - paid, but this browser cannot prove it is the buyer (no bookId returned):
//    reloading never helps; the way in is the recovery email.
//  - an unknown session (404): no payment is known, so none may be claimed.
//  - a momentary 429 / 5xx: the check simply has to be repeated.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";

const navigationMocks = vi.hoisted(() => {
  const push = vi.fn();
  return {
  push,
  router: { push },
  searchParams: new URLSearchParams("session_id=cs_test_paid"),
  };
});

vi.mock("next/navigation", () => ({
  // One stable object, as the real router is: a new one per render would
  // restart the polling effect on every state change.
  useRouter: () => navigationMocks.router,
  useSearchParams: () => navigationMocks.searchParams,
}));

function verifyAnswer(status: number, body: unknown) {
  return { status, ok: status < 400, json: vi.fn().mockResolvedValue(body) };
}

async function renderPage() {
  const { default: CheckoutSuccessClient } = await import(
    "@/app/checkout/success/CheckoutSuccessClient"
  );
  renderWithIntl(React.createElement(CheckoutSuccessClient));
}

describe("checkout success page outcomes", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
    navigationMocks.push.mockReset();
  });

  it("points a buyer this browser cannot recognise to the recovery email", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(verifyAnswer(200, { success: true, data: { status: "paid" } }))
    );
    await renderPage();

    expect(
      await screen.findByRole("heading", { name: /お支払いは完了しています/ })
    ).toBeTruthy();
    const recover = screen.getByRole("link", { name: "購入した絵本を復元する" });
    expect(recover.getAttribute("href")).toBe("/recover");
    // Waiting or reloading cannot fix this, so neither is offered.
    expect(screen.queryByRole("button", { name: "再読み込み" })).toBeNull();
    expect(navigationMocks.push).not.toHaveBeenCalled();
  });

  it("does not claim a completed payment for a session it does not know", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(verifyAnswer(404, { success: false, error: "Payment not found" }))
    );
    await renderPage();

    expect(
      await screen.findByRole("heading", { name: "決済の情報が見つかりませんでした" })
    ).toBeTruthy();
    expect(screen.queryByText(/決済は完了しています/)).toBeNull();
  });

  it("checks again after a momentary server error instead of giving up", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(verifyAnswer(503, { success: false, error: "busy" }))
      .mockResolvedValueOnce(verifyAnswer(429, { success: false, error: "too many" }))
      .mockResolvedValue(
        verifyAnswer(200, { success: true, data: { status: "paid", bookId: "clpaidbook1234567890" } })
      );
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    await waitFor(
      () => expect(navigationMocks.push).toHaveBeenCalledWith("/generate/clpaidbook1234567890"),
      { timeout: 8000 }
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  }, 12000);
});
