// @vitest-environment happy-dom
// LandingShelfArchive wraps the real curved ShelfArchive in demo + embedded mode
// for the LP: no WebGL, no API/localStorage, auto-advances across sample books,
// respects reduced-motion and user control, and opens sample books in place.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LandingShelfArchive } from "@/components/lp/omoide/LandingShelfArchive";
import { classRows, heroBooks } from "@/components/lp/omoide/sampleShelf";

vi.mock("@/components/shelf3d/ShelfInlineReader", () => ({
  default: ({ title, pages, onClose }: { title: string; pages: Array<{ id: string }>; onClose(): void }) => (
    <section data-testid="shelf-inline-reader">
      <p>
        {title} / {pages.length}
      </p>
      <button type="button" onClick={onClose}>
        reader-close
      </button>
    </section>
  ),
}));

function mockMatchMedia(reduced: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

describe("LandingShelfArchive", () => {
  beforeEach(() => {
    mockMatchMedia(false);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders the embedded demo shelf on SSR without h1, join links, share links, or fake dates", () => {
    const markup = renderToStaticMarkup(
      <LandingShelfArchive books={heroBooks("ja")} locale="ja" shelfName="見本の本棚" autoAdvanceMs={3000} />
    );

    expect(markup).toContain('data-shelf-archive-mode="demo"');
    expect(markup).toContain("見本の本棚");
    // Centered on middle index (3 of 8) -> "プログラマーの夜"
    expect(markup).toContain("プログラマーの夜");
    expect(markup).toContain("画面の向こうの世界");
    expect(markup).not.toContain("<h1");
    expect(markup).not.toContain("/join/");
    expect(markup).not.toContain("/share/");
    expect(markup).not.toContain("2026/01/01");
    expect(markup).not.toContain("2026年1月1日");
    expect(markup).not.toContain("<canvas");
  });

  it("auto-advances across sample books, suppresses live announcements during autoplay, and stops when requested", async () => {
    vi.useFakeTimers();
    render(
      <LandingShelfArchive books={heroBooks("ja")} locale="ja" shelfName="見本の本棚" autoAdvanceMs={3000} />
    );

    const slider = screen.getByRole("slider", { name: "巻数の目盛り" });
    expect(slider.getAttribute("aria-valuenow")).toBe("4");
    expect(screen.getByTestId("shelf-archive-stop-autoplay")).toBeTruthy();

    // First auto-advance fires after 1400ms and springs from index 3 -> 4 (No.05).
    await act(async () => {
      vi.advanceTimersByTime(1400 + 800);
    });
    expect(slider.getAttribute("aria-valuenow")).toBe("5");
    expect(within(screen.getByTestId("shelf-archive-caption")).getByText("花屋を始めた朝")).toBeTruthy();
    // Autoplay must not spam screen readers.
    expect(screen.getByTestId("shelf-archive-announce").textContent).toBe("");

    // Clicking the stop button stops autoplay permanently and hides the stop button.
    fireEvent.click(screen.getByTestId("shelf-archive-stop-autoplay"));
    expect(screen.queryByTestId("shelf-archive-stop-autoplay")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(slider.getAttribute("aria-valuenow")).toBe("5");

    // Manual navigation after stopping announces the newly selected book.
    fireEvent.click(screen.getByTestId("shelf-archive-next"));
    await act(async () => {
      vi.advanceTimersByTime(800);
    });
    expect(slider.getAttribute("aria-valuenow")).toBe("6");
    expect(screen.getByTestId("shelf-archive-announce").textContent).toContain("タクシー運転手の夜");
  });

  it("never auto-advances when prefers-reduced-motion is enabled", async () => {
    mockMatchMedia(true);
    vi.useFakeTimers();
    render(
      <LandingShelfArchive books={heroBooks("ja")} locale="ja" shelfName="見本の本棚" autoAdvanceMs={3000} />
    );

    const slider = screen.getByRole("slider", { name: "巻数の目盛り" });
    expect(slider.getAttribute("aria-valuenow")).toBe("4");
    expect(screen.queryByTestId("shelf-archive-stop-autoplay")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(15_000);
    });
    expect(slider.getAttribute("aria-valuenow")).toBe("4");
  });

  it("opens the sample detail sheet and reads the 4-page sample book without API calls or localStorage writes", async () => {
    mockMatchMedia(true);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<LandingShelfArchive books={heroBooks("ja")} locale="ja" shelfName="見本の本棚" />);

    fireEvent.click(screen.getByTestId("shelf-archive-open"));

    const sheet = screen.getByTestId("shelf-archive-sheet");
    expect(within(sheet).getByRole("heading", { name: "プログラマーの夜" })).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId("shelf-archive-excerpt").textContent).toContain("画面の向こうの世界")
    );
    expect(within(sheet).getByText("4ページ")).toBeTruthy();
    // Demo sheet omits fake likes/comments and share links.
    expect(within(sheet).queryByText("いいね")).toBeNull();
    expect(within(sheet).queryByRole("link")).toBeNull();

    fireEvent.click(screen.getByTestId("shelf-archive-read"));
    expect(screen.getByTestId("shelf-inline-reader").textContent).toContain("プログラマーの夜 / 4");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("ehon_read_books")).toBeNull();
  });

  it("closes an open sheet and centers on the new class when books are replaced", async () => {
    mockMatchMedia(true);
    const rows = classRows("ja");
    const { rerender } = render(
      <LandingShelfArchive books={rows[1].books} locale="ja" shelfName={rows[1].title} />
    );

    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    expect(within(screen.getByTestId("shelf-archive-sheet")).getByRole("heading", { name: "自動車整備士" })).toBeTruthy();

    rerender(<LandingShelfArchive books={rows[0].books} locale="ja" shelfName={rows[0].title} />);

    await waitFor(() =>
      expect(within(screen.getByTestId("shelf-archive-sheet")).queryByRole("heading")).toBeNull()
    );
    expect(within(screen.getByTestId("shelf-archive-caption")).getByText("消防士の出動")).toBeTruthy();
  });
});
