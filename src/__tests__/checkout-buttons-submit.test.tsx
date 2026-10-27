// @vitest-environment happy-dom
// UX-01 / UX-04: the two "go to payment" buttons must start exactly one
// checkout per click, and must not stay stuck on "redirecting" when the buyer
// comes back from Stripe with the browser's back button (bfcache restore).
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import PlanSelector from "@/components/PlanSelector";
import RegenerateCheckoutCard from "@/components/RegenerateCheckoutCard";

function restoreFromBackForwardCache() {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: true });
  act(() => {
    window.dispatchEvent(event);
  });
}

describe("checkout buttons", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // A request that never answers keeps the button in its "submitting" state.
    fetchMock = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("PlanSelector starts one checkout even when the button is pressed twice", () => {
    renderWithIntl(
      <PlanSelector interviewId="clxinterviewabcdefghij" illustrationStyle="watercolor" answerCount={5} />
    );
    fireEvent.change(screen.getByLabelText("メールアドレス（購入確認用）"), {
      target: { value: "reader@example.com" },
    });
    const button = screen.getByRole("button", { name: "お支払いへ進む" });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("PlanSelector can be used again after coming back from Stripe", () => {
    renderWithIntl(
      <PlanSelector interviewId="clxinterviewabcdefghij" illustrationStyle="watercolor" answerCount={5} />
    );
    fireEvent.change(screen.getByLabelText("メールアドレス（購入確認用）"), {
      target: { value: "reader@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "お支払いへ進む" }));
    expect(screen.getByRole("button", { name: /決済ページへ移動しています|移動中/ })).toHaveProperty(
      "disabled",
      true
    );

    restoreFromBackForwardCache();

    const button = screen.getByRole("button", { name: "お支払いへ進む" });
    expect(button).toHaveProperty("disabled", false);
    fireEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("RegenerateCheckoutCard starts one checkout even when the button is pressed twice", () => {
    renderWithIntl(<RegenerateCheckoutCard bookId="clxbookabcdefghijklmnop" illustrationStyle="watercolor" />);
    fireEvent.change(screen.getByLabelText(/メールアドレス/), {
      target: { value: "reader@example.com" },
    });
    const button = screen.getByRole("button", { name: "再生成の決済へ進む" });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("RegenerateCheckoutCard keeps the button disabled while it redirects to Stripe", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(
        JSON.stringify({ success: true, data: { checkoutUrl: "about:blank#stripe" } }),
        { headers: { "content-type": "application/json" } }
      )
    );
    renderWithIntl(<RegenerateCheckoutCard bookId="clxbookabcdefghijklmnop" illustrationStyle="watercolor" />);
    fireEvent.change(screen.getByLabelText(/メールアドレス/), {
      target: { value: "reader@example.com" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "再生成の決済へ進む" }));
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "再生成の決済へ進む" })).toBeNull();
  });

  // Adversarial review (2026-10-27): when this book had already been made
  // again, the card jumped to the other book without a word.
  it("RegenerateCheckoutCard says the book was already made again and links to it, instead of jumping there", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ success: true, data: { bookId: "clxnewversionabcdefghijk" } }), {
        headers: { "content-type": "application/json" },
      })
    );
    const before = window.location.href;
    renderWithIntl(<RegenerateCheckoutCard bookId="clxbookabcdefghijklmnop" illustrationStyle="watercolor" />);
    fireEvent.change(screen.getByLabelText(/メールアドレス/), {
      target: { value: "reader@example.com" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "再生成の決済へ進む" }));
    });

    expect(window.location.href).toBe(before);
    expect(screen.getByRole("status").textContent).toContain("すでに作り直しの注文があります");
    expect(screen.getByRole("link", { name: "作り直した絵本を見る" }).getAttribute("href")).toBe(
      "/book/clxnewversionabcdefghijk"
    );
    expect(screen.getByRole("button", { name: "再生成の決済へ進む" })).toBeTruthy();
  });
});
