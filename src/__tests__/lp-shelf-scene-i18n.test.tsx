// @vitest-environment happy-dom
// LP decorative bookshelf (ShelfScene) i18n: the sample book titles that dress
// the shared shelf must render in English on the /en landing page and stay
// byte-identical in Japanese on the default landing page.

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ShelfScene } from "@/components/lp/omoide/ShelfScene";

vi.mock("next-intl/server", () => ({
  getLocale: vi.fn().mockResolvedValue("ja"),
}));

// One full workshop cycle: 6 stage ticks + 1 tick that drops the finished
// book onto the featured shelf (STAGE_MS = 950 in ShelfScene).
const ONE_BOOK_CYCLE_MS = 950 * 7;

describe("LP shelf scene decorative titles (i18n)", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("renders English class tabs, active class shelf books, and workshop labels on /en", async () => {
    const { default: EnglishHomePage } = await import("@/app/en/page");
    const markup = renderToStaticMarkup(React.createElement(EnglishHomePage));

    expect(markup).toContain("Class 3-A");
    expect(markup).toContain("Class 3-B");
    expect(markup).toContain("Class 3-C");

    // Active default class (3-A) books and hero books (including 3-B) appear immediately in SSR
    expect(markup).toContain("Taking Over the Farm");
    expect(markup).toContain("Night Shifts as a Taxi Driver");

    // workshop stage labels
    expect(markup).toContain("Summarizing your story");
    expect(markup).toContain("Sketching illustrations");

    // must NOT leak the Japanese decorative titles
    expect(markup).not.toContain("農家を継いで");
    expect(markup).not.toContain("タクシー運転手の夜");
    expect(markup).not.toContain("3年A組");
    expect(markup).not.toContain("シナリオ要約");
  });

  it("keeps the Japanese class tabs, active class shelf books, and workshop labels on /", async () => {
    const { default: HomePage } = await import("@/app/page");
    const markup = renderToStaticMarkup(await HomePage());

    expect(markup).toContain("みんなの絵本");
    expect(markup).toContain("3年A組");
    expect(markup).toContain("3年B組");
    expect(markup).toContain("3年C組");
    expect(markup).toContain("農家を継いで");
    expect(markup).toContain("タクシー運転手の夜");
    expect(markup).toContain("シナリオ要約");

    // the ja page must not show the English shelf decoration
    expect(markup).not.toContain("Taking Over the Farm");
    expect(markup).not.toContain("Class 3-A");
  });

  it("switches class tabs in both locales without leaking the other language", () => {
    const enView = render(<ShelfScene embedded locale="en" />);
    expect(enView.container.innerHTML).toContain("Taking Over the Farm");
    fireEvent.click(screen.getByRole("button", { name: /Class 3-B/ }));
    expect(enView.container.innerHTML).toContain("Night Shifts as a Taxi Driver");
    expect(enView.container.innerHTML).not.toContain("タクシー運転手の夜");
    fireEvent.click(screen.getByRole("button", { name: /Class 3-C/ }));
    expect(enView.container.innerHTML).toContain("Life as an Illustrator");
    expect(enView.container.innerHTML).not.toContain("イラストレーターの仕事部屋");
    enView.unmount();

    const jaView = render(<ShelfScene embedded locale="ja" />);
    expect(jaView.container.innerHTML).toContain("農家を継いで");
    fireEvent.click(screen.getByRole("button", { name: /3年B組/ }));
    expect(jaView.container.innerHTML).toContain("タクシー運転手の夜");
    expect(jaView.container.innerHTML).not.toContain("Night Shifts as a Taxi Driver");
    fireEvent.click(screen.getByRole("button", { name: /3年C組/ }));
    expect(jaView.container.innerHTML).toContain("イラストレーターの仕事部屋");
    expect(jaView.container.innerHTML).not.toContain("Life as an Illustrator");
  });

  it("lands an English featured book on the shelf after one workshop cycle", () => {
    vi.useFakeTimers();
    const { container } = render(<ShelfScene locale="en" />);

    act(() => {
      vi.advanceTimersByTime(ONE_BOOK_CYCLE_MS);
    });

    const html = container.innerHTML;
    expect(html).toContain("Becoming a Nurse");
    expect(html).toContain("Yuki");
    expect(html).not.toContain("看護師になった私");
  });

  it("keeps the illustrated binding through every workshop step and onto the shelf", () => {
    vi.useFakeTimers();
    const { container } = render(<ShelfScene locale="ja" />);
    const desk = container.querySelector(".workshop-desk")!;
    const binding = desk.querySelector(".sample-binding")!;
    expect(binding.querySelector(".shelf-binding__title")?.textContent).toBe("看護師になった私");
    expect(binding.querySelector(".shelf-binding__author")?.textContent).toBe("ユキ");
    expect(binding.querySelector("img")?.getAttribute("src")).toBe("/lp/wide/featured-nurse-dawn.webp");
    for (let stage = 0; stage < 7; stage++) {
      expect(desk.getAttribute("data-stage")).toBe(String(stage));
      expect(desk.querySelector(".sample-binding")).toBe(binding);
      act(() => { vi.advanceTimersByTime(950); });
    }
    expect(container.querySelector("[data-scroll-shelf] .sample-binding")?.outerHTML).toBe(binding.outerHTML);
    expect(desk.querySelector(".shelf-binding__title")?.textContent).toBe("三代目のラーメン屋");
  });

  it("lands the unchanged Japanese featured book on the shelf after one workshop cycle", () => {
    vi.useFakeTimers();
    const { container } = render(<ShelfScene locale="ja" />);

    act(() => {
      vi.advanceTimersByTime(ONE_BOOK_CYCLE_MS);
    });

    const html = container.innerHTML;
    expect(html).toContain("看護師になった私");
    expect(html).toContain("ユキ");
    expect(html).not.toContain("Becoming a Nurse");
  });
});
