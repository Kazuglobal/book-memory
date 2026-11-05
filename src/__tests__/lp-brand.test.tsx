// @vitest-environment happy-dom
// UX-07: the service was renamed to おもいだな / Omoidana (2026-09-28), but the
// landing page still drew the old "omoide·ehon" wordmark in its header (also
// the home link's accessible name), footer, sample cover and interview demo.
// A <span> around the dot split the word, so the rename search missed it.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OMOIDE_COPY } from "@/components/lp/omoide/copy";
import { LPNav } from "@/components/lp/omoide/Nav";
import { Footer } from "@/components/lp/omoide/Sections";
import { InterviewDemo } from "@/components/lp/omoide/InterviewDemo";
import { Book } from "@/components/lp/omoide/Book";
import { HeroLottie } from "@/components/lp/omoide/HeroLottie";

vi.mock("lottie-web/build/player/lottie_light", () => ({
  default: { loadAnimation: () => ({ destroy: vi.fn() }) },
}));

describe.each(["ja", "en"] as const)("landing page brand (%s)", (locale) => {
  const copy = OMOIDE_COPY[locale];
  const brand = locale === "ja" ? "おもいだな" : "Omoidana";

  afterEach(() => {
    cleanup();
  });

  it("names the service in the header and its home link", () => {
    const { container } = render(<LPNav copy={copy} lang={locale} setLang={vi.fn()} />);
    const home = container.querySelector("header a") as HTMLAnchorElement;
    expect(home.textContent).toContain(brand);
    expect(container.textContent).not.toMatch(/omoide|ehon/i);
  });

  it("names the service in the footer with the current year", () => {
    const { container } = render(<Footer copy={copy} />);
    expect(container.textContent).toContain(brand);
    expect(container.textContent).toContain(`© ${new Date().getFullYear()}`);
    expect(container.textContent).not.toMatch(/omoide|ehon/i);
  });

  it("never shows the old name in the interview demo or the sample book", () => {
    const demo = render(<InterviewDemo copy={copy} />);
    expect(demo.container.textContent).not.toMatch(/omoide|ehon/i);
    demo.unmount();

    const book = render(<Book locale={locale} />);
    expect(book.container.textContent).not.toMatch(/omoide|ehon/i);
  });

  it("labels the hero animation in the page language", () => {
    render(<HeroLottie label={copy.heroAnimationLabel} />);
    expect(
      screen.getByRole("img", {
        name: locale === "ja" ? "絵本が開くアニメーション" : "Animation of a picture book opening",
      })
    ).toBeTruthy();
  });
});
