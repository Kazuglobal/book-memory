// @vitest-environment happy-dom
// UX queue A-4: a disabled primary button must say what is still missing.

import React from "react";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/test-utils/intl";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/ShelfJoinCta", () => ({
  trackShelfEngagement: vi.fn(),
}));

describe("ShelfJoinForm missing-input hint", () => {
  afterEach(() => {
    cleanup();
  });

  async function renderForm(locale: "ja" | "en" = "ja") {
    const ShelfJoinForm = (await import("@/components/ShelfJoinForm")).default;
    return renderWithIntl(
      <ShelfJoinForm shelfName="同期会 2026" joinToken="550e8400-e29b-41d4-a716-446655440000" />,
      { locale },
    );
  }

  it("lists everything that is missing on first render", async () => {
    await renderForm();

    const hint = screen.getByRole("status");
    expect(hint.textContent).toContain("名前の入力");
    expect(hint.textContent).toContain("公開への同意");
    expect(hint.textContent).toContain("利用規約・年齢の確認");
    const button = screen.getByRole("button", { name: "この名前で参加する" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-describedby")).toBe(hint.id);
  });

  it("drops items as they are completed and disappears when all are done", async () => {
    await renderForm();

    fireEvent.change(screen.getByLabelText("表示する名前"), {
      target: { value: "山田太郎" },
    });
    expect(screen.getByRole("status").textContent).not.toContain("名前の入力");
    expect(screen.getByRole("status").textContent).toContain("公開への同意");

    fireEvent.click(screen.getByRole("checkbox", { name: /本棚に公開される/ }));
    expect(screen.getByRole("status").textContent).not.toContain("公開への同意");

    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));
    expect(screen.queryByRole("status")).toBeNull();
    const button = screen.getByRole("button", { name: "この名前で参加する" });
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(button.getAttribute("aria-describedby")).toBeNull();
  });

  it("renders the English hint in the en locale", async () => {
    await renderForm("en");

    expect(screen.getByRole("status").textContent).toContain("Still needed:");
    expect(screen.getByRole("status").textContent).toContain("enter your name");
  });
});

describe("PlanSelector email-required hint", () => {
  afterEach(() => {
    cleanup();
  });

  async function renderSelector() {
    const PlanSelector = (await import("@/components/PlanSelector")).default;
    return renderWithIntl(
      <PlanSelector interviewId="clxinterviewabcdefghij" illustrationStyle="watercolor" answerCount={5} />,
    );
  }

  it("explains why the payment button is disabled until an email is entered", async () => {
    await renderSelector();

    const hint = screen.getByText("メールアドレスを入力すると、お支払いへ進めます。");
    const button = screen.getByRole("button", { name: "お支払いへ進む" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-describedby")).toBe(hint.id);
  });

  it("removes the hint and enables the button once an email is entered", async () => {
    await renderSelector();

    fireEvent.change(screen.getByLabelText(/メールアドレス/), {
      target: { value: "a@example.com" },
    });

    expect(screen.queryByText("メールアドレスを入力すると、お支払いへ進めます。")).toBeNull();
    const button = screen.getByRole("button", { name: "お支払いへ進む" });
    expect(button.hasAttribute("disabled")).toBe(false);
  });
});
