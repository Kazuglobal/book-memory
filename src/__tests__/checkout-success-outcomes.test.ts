// @vitest-environment happy-dom
// SUX-03: three answers of /api/checkout/verify all ended on one screen that
// said "payment complete, the book is taking a while — wait or reload":
//  - paid, but this browser cannot prove it is the buyer (no bookId returned):
//    reloading never helps; the way in is the recovery email.
//  - an unknown session (404): no payment is known, so none may be claimed.
//  - a momentary 429 / 5xx: the check simply has to be repeated.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen } from "@testing-library/react";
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

function verifyAnswer(status: number, body: unknown, headers?: HeadersInit) {
  return Response.json(body, { status, headers });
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
    vi.useRealTimers();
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
    expect(screen.getByText(/絵本の生成が完了してから/)).toBeTruthy();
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

  it("retries server errors and waits for Retry-After before retrying a 429", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(verifyAnswer(503, { success: false, error: "busy" }))
      .mockResolvedValueOnce(verifyAnswer(429, { success: false, error: "too many" }, { "Retry-After": "120" }))
      .mockResolvedValueOnce(
        verifyAnswer(200, { success: true, data: { status: "paid", bookId: "clpaidbook1234567890" } })
      )
      .mockResolvedValueOnce(verifyAnswer(200, { success: true, data: { acknowledged: true } }));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(119_999));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(1));
    // 3rd call: GET verify -> paid + bookId; 4th call: POST ack proving cookie receipt.
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      "/api/checkout/verify?session_id=cs_test_paid",
      { method: "POST", credentials: "same-origin", keepalive: true }
    );
    expect(navigationMocks.push).toHaveBeenCalledWith("/generate/clpaidbook1234567890");
  });

  it("still navigates to /generate if the claim-ack POST fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        verifyAnswer(200, { success: true, data: { status: "paid", bookId: "clpaidbook1234567890" } })
      )
      .mockRejectedValueOnce(new Error("network blip"));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    await vi.waitFor(() => {
      expect(navigationMocks.push).toHaveBeenCalledWith("/generate/clpaidbook1234567890");
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("navigates to /generate after the bounded timeout even when the claim-ack POST hangs", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        verifyAnswer(200, { success: true, data: { status: "paid", bookId: "clpaidbook1234567890" } })
      )
      .mockImplementationOnce(() => new Promise(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    await act(() => vi.advanceTimersByTimeAsync(1_499));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(navigationMocks.push).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(navigationMocks.push).toHaveBeenCalledWith("/generate/clpaidbook1234567890");
  });

  it.each(["server errors", "pending payment"])("keeps payment unverified after repeated %s", async (outcome) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => outcome === "server errors"
      ? verifyAnswer(503, { success: false, error: "busy" })
      : verifyAnswer(200, { success: true, data: { status: "pending" } }));
    vi.stubGlobal("fetch", fetchMock);
    await renderPage();

    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(fetchMock).toHaveBeenCalledTimes(30);
    expect(screen.getByRole("heading", { name: "お支払い状況を確認できませんでした" })).toBeTruthy();
    expect(screen.queryByText(/決済は完了しています/)).toBeNull();
  });
});
