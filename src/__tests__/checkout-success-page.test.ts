// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";

const navigationMocks = vi.hoisted(() => {
  const push = vi.fn();
  return { push, router: { push }, searchParams: new URLSearchParams("session_id=cs_test_paid") };
});

vi.mock("next/navigation", () => ({
  useRouter: () => navigationMocks.router,
  useSearchParams: () => navigationMocks.searchParams,
}));

describe("checkout success page", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
    navigationMocks.push.mockReset();
    navigationMocks.searchParams = new URLSearchParams("session_id=cs_test_paid");
  });

  it("continues to generation when localStorage is unavailable after payment", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: { status: "paid", bookId: "clpaidbook1234567890" },
        }),
      })
    );
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });

    const { default: CheckoutSuccessClient } = await import(
      "@/app/checkout/success/CheckoutSuccessClient"
    );
    renderWithIntl(React.createElement(CheckoutSuccessClient));

    await waitFor(() => {
      expect(navigationMocks.push).toHaveBeenCalledWith(
        "/generate/clpaidbook1234567890"
      );
    });
  });

  it("shows the book waiting stage while generation is being prepared", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: { status: "processing", paymentId: "pay_1" },
        }),
      })
    );

    const { default: CheckoutSuccessClient } = await import(
      "@/app/checkout/success/CheckoutSuccessClient"
    );
    renderWithIntl(React.createElement(CheckoutSuccessClient));

    expect(
      await screen.findByRole("heading", { name: "ただいま、絵本を制作中です" })
    ).toBeTruthy();
    expect(screen.getByText("お話を組み立てています")).toBeTruthy();
    expect(screen.getByText("まもなく生成画面へ移動します")).toBeTruthy();
  });

  // UX-R08: opened without a session (bookmark, shared link, lost query) it
  // used to claim "決済は完了しています" with only a reload button.
  it("does not claim a payment it cannot see, and shows where the books are", async () => {
    navigationMocks.searchParams = new URLSearchParams("");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { default: CheckoutSuccessClient } = await import(
      "@/app/checkout/success/CheckoutSuccessClient"
    );
    renderWithIntl(React.createElement(CheckoutSuccessClient));

    expect(
      await screen.findByRole("heading", { level: 1, name: "決済の情報が見つかりませんでした" })
    ).toBeTruthy();
    expect(screen.queryByText(/決済は完了しています/)).toBeNull();
    expect(screen.getByRole("link", { name: "マイライブラリを開く" }).getAttribute("href")).toBe(
      "/library"
    );
    expect(
      screen.getByRole("link", { name: "購入した絵本を復元する" }).getAttribute("href")
    ).toBe("/recover");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers support and the library when the order needs a manual check", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: { status: "paid_integrity_mismatch" },
        }),
      })
    );

    const { default: CheckoutSuccessClient } = await import(
      "@/app/checkout/success/CheckoutSuccessClient"
    );
    renderWithIntl(React.createElement(CheckoutSuccessClient));

    expect(
      await screen.findByRole("heading", { level: 1, name: /内容の確認が必要です/ })
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "サポート・お問い合わせ" }).getAttribute("href")).toBe(
      "/support"
    );
    expect(screen.getByRole("link", { name: "マイライブラリを開く" })).toBeTruthy();
  });

  // UX-04: leaving the page must stop the polling, or a late answer navigates
  // the reader away from wherever they went next.
  it("stops polling and never navigates after the page is left", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: { status: "pending", paymentId: "pay_1" },
        }),
      });
      vi.stubGlobal("fetch", fetchMock);

      const { default: CheckoutSuccessClient } = await import(
        "@/app/checkout/success/CheckoutSuccessClient"
      );
      const { unmount } = renderWithIntl(React.createElement(CheckoutSuccessClient));
      await vi.advanceTimersByTimeAsync(100);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      unmount();
      fetchMock.mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: { status: "paid", bookId: "clpaidbook1234567890" },
        }),
      });
      await vi.advanceTimersByTimeAsync(10_000);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(navigationMocks.push).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders the waiting stage in English for the en locale", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: { status: "processing", paymentId: "pay_1" },
        }),
      })
    );

    const { default: CheckoutSuccessClient } = await import(
      "@/app/checkout/success/CheckoutSuccessClient"
    );
    renderWithIntl(React.createElement(CheckoutSuccessClient), {
      locale: "en",
    });

    expect(
      await screen.findByText("Putting your story together")
    ).toBeTruthy();
    expect(
      screen.getByText("Taking you to the creation screen shortly")
    ).toBeTruthy();
  });
});
