// @vitest-environment happy-dom
// i18n smoke tests for the plan-select funnel step: the ja catalog must keep
// the exact shipped strings, and the en locale must render English copy.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import PlanSelector from "@/components/PlanSelector";
import FreeBookCard from "@/components/FreeBookCard";

const baseProps = {
  interviewId: "clxinterviewabcdefghij",
  illustrationStyle: "watercolor",
  answerCount: 5,
};

describe("PlanSelector i18n", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the shipped Japanese copy by default", () => {
    renderWithIntl(<PlanSelector {...baseProps} />);

    expect(screen.getByRole("button", { name: "お支払いへ進む" })).toBeTruthy();
    expect(screen.getByText("おすすめ")).toBeTruthy();
    expect(screen.getByLabelText("メールアドレス（購入確認用）")).toBeTruthy();
    expect(screen.getByText(/購入前の回答は引き継げない/)).toBeTruthy();
    expect(screen.getByLabelText("カスタムプランのページ数")).toBeTruthy();
    expect(screen.getByText("17ページ選択中")).toBeTruthy();
    expect(
      screen.getByText("Stripeの安全な決済ページに移動します"),
    ).toBeTruthy();
  });

  it("renders the English copy under the en locale", () => {
    renderWithIntl(<PlanSelector {...baseProps} />, { locale: "en" });

    expect(
      screen.getByRole("button", { name: /Continue to payment/ }),
    ).toBeTruthy();
    expect(screen.getByText("Recommended")).toBeTruthy();
    expect(
      screen.getByLabelText("Email address (for order confirmation)"),
    ).toBeTruthy();
    expect(screen.getByText("17 pages selected")).toBeTruthy();
    // Plan names come from the shared constants via pickText.
    expect(screen.getByText("Standard")).toBeTruthy();
  });

  it("presents the terms, privacy policy and tokusho before payment", () => {
    renderWithIntl(<PlanSelector {...baseProps} />);

    expect(screen.getByText(/お支払いに進むと/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "利用規約" }).getAttribute("href"),
    ).toBe("/legal/terms");
    expect(
      screen
        .getByRole("link", { name: "プライバシーポリシー" })
        .getAttribute("href"),
    ).toBe("/legal/privacy");
    expect(
      screen
        .getByRole("link", { name: "特定商取引法に基づく表記" })
        .getAttribute("href"),
    ).toBe("/legal/tokusho");
  });

  it("keeps the custom page slider outside the plan control and supports arrow-key selection", () => {
    renderWithIntl(<PlanSelector {...baseProps} />);
    const custom = screen.getByRole("radio", { name: /カスタム/ });
    const slider = screen.getByRole("slider", { name: "カスタムプランのページ数" });
    expect(custom.contains(slider)).toBe(false);
    fireEvent.click(custom);
    expect(custom.getAttribute("aria-checked")).toBe("true");
    expect(custom.tabIndex).toBe(0);
    expect(slider.tabIndex).toBe(0);
    expect(custom.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.keyDown(custom, { key: "ArrowLeft" });
    expect(custom.getAttribute("aria-checked")).toBe("false");
  });
});

describe("FreeBookCard i18n", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the shipped Japanese copy by default", () => {
    renderWithIntl(
      <FreeBookCard
        interviewId={baseProps.interviewId}
        illustrationStyle={baseProps.illustrationStyle}
        turnstileSiteKey="1x00000000000000000000AA"
      />,
    );

    expect(screen.getByText("まずは無料でお試し")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "2ページ無料でつくる" }),
    ).toBeTruthy();
  });

  it("renders the English copy under the en locale", () => {
    renderWithIntl(
      <FreeBookCard
        interviewId={baseProps.interviewId}
        illustrationStyle={baseProps.illustrationStyle}
        turnstileSiteKey="1x00000000000000000000AA"
      />,
      {
        locale: "en",
      },
    );

    expect(screen.getByText("Try free first")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Create free 2-page book" }),
    ).toBeTruthy();
  });
});
