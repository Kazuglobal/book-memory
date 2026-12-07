// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OMOIDE_COPY } from "@/components/lp/omoide/copy";
import { LPNav } from "@/components/lp/omoide/Nav";
import { PlanPicker } from "@/components/lp/omoide/Pricing";
import { ShareSection } from "@/components/lp/omoide/Share";
import { Faq } from "@/components/lp/omoide/Faq";

vi.mock("@/components/lp/omoide/Book", () => ({ Book: () => <div>Sample book</div> }));
afterEach(cleanup);

describe.each(["ja", "en"] as const)("LP interactions (%s)", (locale) => {
  const copy = OMOIDE_COPY[locale];

  it("names language choices and indicates the current language", () => {
    render(<LPNav copy={copy} lang={locale} setLang={vi.fn()} />);
    expect(screen.getByRole("button", { name: locale === "ja" ? "日本語" : "English" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("link", { name: copy.nav.plans }).getAttribute("href")).toBe("#plans");
  });

  it("selects custom pricing and adjusts pages independently of the selection button", () => {
    render(<PlanPicker copy={copy} ctaHref="/shelf/new" />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(copy.plans.customLabel) }));
    const slider = screen.getByRole("slider");
    expect(slider.closest("button")).toBeNull();
    fireEvent.change(slider, { target: { value: "30" } });
    expect(screen.getAllByText("¥2,600")).toHaveLength(2);
    expect(screen.getByRole("button", { name: new RegExp(copy.plans.customLabel) }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: new RegExp(copy.plans.fixed[0].name) }));
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("keeps IME confirmation separate from submitting a sample comment", () => {
    render(<ShareSection copy={copy} />);
    const input = screen.getByRole("textbox", { name: copy.share.input });
    const send = screen.getByRole("button", { name: locale === "ja" ? "コメントを送信" : "Send comment" });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: "変換中のコメント" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect((input as HTMLInputElement).value).toBe("変換中のコメント");
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(screen.queryByText("変換中のコメント")).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getAllByText("変換中のコメント")).toHaveLength(1);
    expect((input as HTMLInputElement).value).toBe("");
  });

  it("hides collapsed FAQ answers and associates the expanded answer", () => {
    render(<Faq copy={copy} />);
    const first = screen.getByRole("button", { name: new RegExp(copy.faq.items[0].q.replace(/[?？]/g, "")) });
    const panel = document.getElementById(first.getAttribute("aria-controls")!);
    expect(panel?.textContent).toBe(copy.faq.items[0].a);
    expect(panel?.hidden).toBe(false);
    fireEvent.click(first);
    expect(panel?.hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(copy.faq.items[1].q.replace(/[?？]/g, "")) }));
    expect(screen.getByText(copy.faq.items[1].a).hidden).toBe(false);
  });
});
