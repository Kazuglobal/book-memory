// @vitest-environment happy-dom
// UX-04: the single-use recovery token must be posted only once.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import RecoverConfirmForm from "@/components/RecoverConfirmForm";

describe("RecoverConfirmForm", () => {
  afterEach(() => {
    cleanup();
  });

  it("lets the first submit through and blocks a second one", () => {
    const { container } = render(<RecoverConfirmForm token="tok_123" label="絵本を復元する" />);
    const form = container.querySelector("form")!;

    const first = createEvent.submit(form);
    fireEvent(form, first);
    expect(first.defaultPrevented).toBe(false);

    const second = createEvent.submit(form);
    fireEvent(form, second);
    expect(second.defaultPrevented).toBe(true);
    expect(
      screen.getByRole("button", { name: "絵本を復元する" }).getAttribute("aria-disabled")
    ).toBe("true");
  });

  it("posts the token to the redeem endpoint", () => {
    const { container } = render(<RecoverConfirmForm token="tok_123" label="絵本を復元する" />);
    const form = container.querySelector("form")!;
    expect(form.getAttribute("action")).toBe("/api/books/recover/redeem");
    expect(form.getAttribute("method")).toBe("post");
    expect((container.querySelector('input[name="token"]') as HTMLInputElement).value).toBe("tok_123");
  });
});
