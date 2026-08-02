// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import BookRecoveryForm from "@/components/BookRecoveryForm";

describe("BookRecoveryForm", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("connects help and errors to the email field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          success: false,
          error: "送信に失敗しました。もう一度お試しください。",
        }),
      })
    );
    renderWithIntl(React.createElement(BookRecoveryForm));

    const input = screen.getByLabelText("購入時のメールアドレス");
    fireEvent.change(input, { target: { value: "person@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "復元リンクを送る" }));

    const alert = await screen.findByRole("alert");
    expect(alert.getAttribute("aria-live")).toBe("assertive");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain("recovery-email-error");
  });

  it("renders the English copy under the en locale", () => {
    renderWithIntl(React.createElement(BookRecoveryForm), { locale: "en" });

    expect(
      screen.getByLabelText("Email address used at purchase")
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Send recovery link" })
    ).toBeTruthy();
  });
});
