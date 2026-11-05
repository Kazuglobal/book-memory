// @vitest-environment happy-dom
// UX-08: landing-page details that hurt on phones and for assistive tech —
// 6px page dots (below the 24px minimum target), a fake "send" button in the
// interview demo, a demo that autoplays despite "reduce motion", sideways
// scrolling shelves that keyboards cannot reach, a pricing CTA that promised
// the chosen plan, and three style tiles squeezed into a phone row.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { OMOIDE_COPY } from "@/components/lp/omoide/copy";
import { Book } from "@/components/lp/omoide/Book";
import { InterviewDemo } from "@/components/lp/omoide/InterviewDemo";
import { ShelfScene } from "@/components/lp/omoide/ShelfScene";
import { PlanPicker } from "@/components/lp/omoide/Pricing";
import { StylesSection } from "@/components/lp/omoide/Sections";

const ja = OMOIDE_COPY.ja;

function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: reduce,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("landing page on phones (UX-08)", () => {
  it("gives every page dot a 24px target", () => {
    render(<Book locale="ja" />);
    const dot = screen.getByRole("button", { name: "見開き1へ" });
    expect(dot.style.width).toBe("24px");
    expect(dot.style.height).toBe("24px");
  });

  it("draws the demo's send control as decoration, not a button that does nothing", () => {
    mockReducedMotion(false);
    render(<InterviewDemo copy={ja} />);
    expect(screen.queryByRole("button", { name: ja.demo.send })).toBeNull();
  });

  it("does not autoplay the demo when the reader asked for less motion", async () => {
    mockReducedMotion(true);
    await act(async () => {
      render(<InterviewDemo copy={ja} />);
    });
    expect(screen.getByRole("button", { name: "▶ 再生" })).toBeTruthy();
  });

  it("lets keyboards reach the sideways-scrolling shelves", () => {
    const { container } = render(<ShelfScene locale="ja" />);
    const scrollers = Array.from(container.querySelectorAll<HTMLElement>("[data-scroll-shelf]"));
    expect(scrollers.length).toBeGreaterThan(0);
    for (const scroller of scrollers) {
      expect(scroller.tabIndex).toBe(0);
      expect(scroller.getAttribute("role")).toBe("region");
      expect(scroller.getAttribute("aria-label")).toBeTruthy();
    }
  });

  it("says the plan is chosen later, instead of promising the selected one", () => {
    render(<PlanPicker copy={ja} ctaHref="/shelf/new" />);
    expect(screen.queryByText(/このプランで作る/)).toBeNull();
    expect(screen.getByText(ja.plans.ctaNote)).toBeTruthy();
  });

  it("marks the style tiles so phones can show two per row", () => {
    const { container } = render(<StylesSection copy={ja} />);
    expect(container.querySelector(".omoide-style-tiles")).toBeTruthy();
  });
});
