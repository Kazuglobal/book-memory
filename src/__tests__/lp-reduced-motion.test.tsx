// @vitest-environment happy-dom
// LP 3D shelf queue 2026-09-28, #7: the LP's JS-driven motion (auto page flip,
// the workshop cycle) stops for visitors who ask for reduced motion.
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Book } from "@/components/lp/omoide/Book";
import { ShelfScene } from "@/components/lp/omoide/ShelfScene";

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
  );
}

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

const flippedLeaves = () => document.querySelectorAll(".book-leaf.flipped").length;

describe("LP motion honours prefers-reduced-motion", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("auto-flips the hero book normally", async () => {
    stubReducedMotion(false);
    render(<Book width={520} height={340} locale="ja" autoFlip controls={false} />);

    await advance(1600 + 2400);
    expect(flippedLeaves()).toBeGreaterThan(0);
  });

  it("never auto-flips the hero book when motion is reduced", async () => {
    stubReducedMotion(true);
    render(<Book width={520} height={340} locale="ja" autoFlip controls={false} />);

    await advance(20_000);
    expect(flippedLeaves()).toBe(0);
  });

  it("shows the finished workshop and every featured book, without cycling, when motion is reduced", async () => {
    stubReducedMotion(true);
    render(<ShelfScene embedded locale="ja" />);
    await advance(0);

    expect(screen.getByText("1998年 3年同期会 · 5/5冊")).toBeTruthy();
    const progress = screen.getByText("100%");
    await advance(20_000);
    expect(screen.getByText("1998年 3年同期会 · 5/5冊")).toBeTruthy();
    expect(progress.isConnected).toBe(true);
  });
});
