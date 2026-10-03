// @vitest-environment happy-dom

// Smoke tests for the migrated StyleSelector: the ja catalog must reproduce the
// exact shipped Japanese copy, and the en locale must render English copy.

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import StyleSelector from "@/components/StyleSelector";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("StyleSelector", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the shipped Japanese copy by default", () => {
    renderWithIntl(<StyleSelector interviewId="clxinterviewabcdefghij" />);

    expect(screen.getByText("水彩画")).toBeTruthy();
    expect(screen.getByText("やわらかなタッチの水彩イラスト")).toBeTruthy();
    expect(screen.getByText("水彩のにじみ")).toBeTruthy();
    expect(screen.getByLabelText("水彩画の絵柄プレビュー")).toBeTruthy();
    expect(screen.getByText("絵柄をひとつ選んでください")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "この絵柄でプランを選ぶ" })
    ).toBeTruthy();
  });

  it("interpolates the selected style name into the footer hint", () => {
    renderWithIntl(<StyleSelector interviewId="clxinterviewabcdefghij" />);

    expect(screen.getByRole("button", { name: /水彩画/ }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByText("水彩画"));

    expect(screen.getByText("「水彩画」を選択中")).toBeTruthy();
    expect(screen.getByRole("button", { name: /水彩画/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("renders the English copy under the en locale", () => {
    renderWithIntl(<StyleSelector interviewId="clxinterviewabcdefghij" />, {
      locale: "en",
    });

    expect(screen.getByText("Watercolor")).toBeTruthy();
    expect(screen.getByLabelText("Watercolor style preview")).toBeTruthy();
    expect(screen.getByText("Choose one art style to continue")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Choose a plan with this style" })
    ).toBeTruthy();
  });
});
