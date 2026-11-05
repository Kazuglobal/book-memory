// @vitest-environment happy-dom
// UX-12 / UX-R03: the regenerate card hid the custom page slider inside a
// <button> (axe nested-interactive), left it unlabeled and 8px tall, and did
// not say which plan was selected.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import RegenerateCheckoutCard from "@/components/RegenerateCheckoutCard";

describe("RegenerateCheckoutCard accessibility", () => {
  afterEach(() => {
    cleanup();
  });

  it("tells which plan is selected", () => {
    renderWithIntl(<RegenerateCheckoutCard bookId="clxbookabcdefghijklmnop" illustrationStyle="watercolor" />);

    const standard = screen.getByRole("button", { name: /スタンダード/ });
    const light = screen.getByRole("button", { name: /ライト/ });
    expect(standard.getAttribute("aria-pressed")).toBe("true");
    expect(light.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(light);
    expect(light.getAttribute("aria-pressed")).toBe("true");
  });

  it("gives the custom page slider a name and keeps it out of any button", () => {
    renderWithIntl(<RegenerateCheckoutCard bookId="clxbookabcdefghijklmnop" illustrationStyle="watercolor" />);

    const slider = screen.getByRole("slider", { name: "カスタムプランのページ数" });
    expect(slider.closest("button")).toBeNull();

    fireEvent.change(slider, { target: { value: "20" } });
    expect(
      screen.getByRole("button", { name: /カスタム/ }).getAttribute("aria-pressed")
    ).toBe("true");
  });

  it("stacks the plans on narrow screens so names never break mid-word", () => {
    const { container } = renderWithIntl(
      <RegenerateCheckoutCard bookId="clxbookabcdefghijklmnop" illustrationStyle="watercolor" />
    );
    const grid = screen.getByRole("button", { name: /スタンダード/ }).parentElement as HTMLElement;
    expect(grid.className).toContain("grid-cols-1");
    expect(grid.className).toContain("sm:grid-cols-3");
    expect(container).toBeTruthy();
  });
});
