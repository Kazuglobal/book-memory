// @vitest-environment happy-dom
// UX-04: the organizer's bulk-payment button stayed on "redirecting" forever
// after the server refused the purchase, so the error could not be fixed and
// retried without reloading the page.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import ShelfPackPanel from "@/components/ShelfPackPanel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));

describe("ShelfPackPanel purchase", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("gives the button back with the reason when the server refuses the purchase", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        json: async () => ({ success: false, error: "人数を確認してください" }),
      }))
    );
    const { container } = renderWithIntl(<ShelfPackPanel shelfId="shelf_1" packs={[]} />);

    fireEvent.change(container.querySelector('input[type="email"]')!, {
      target: { value: "kanji@example.com" },
    });
    fireEvent.submit(container.querySelector("form")!);

    expect(await screen.findByText("人数を確認してください")).toBeTruthy();
    const submit = container.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
  });
});
