// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";

const navigationMocks = vi.hoisted(() => ({
  push: vi.fn(),
  searchParams: new URLSearchParams("session_id=cs_test_paid"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigationMocks.push }),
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
          data: { status: "pending", paymentId: "pay_1" },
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

  it("renders the waiting stage in English for the en locale", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: true,
          data: { status: "pending", paymentId: "pay_1" },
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
