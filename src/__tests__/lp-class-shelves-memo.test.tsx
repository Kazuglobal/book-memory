// @vitest-environment happy-dom
// LP 3D shelf queue 2026-09-28, 9e: the workshop ticks every 950ms; that must
// not re-render the class shelves (and with them the 3D stage).
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const renders = { count: 0 };
vi.mock("@/components/lp/omoide/LandingShelf3D", () => ({
  LandingShelf3D: () => {
    renders.count += 1;
    return null;
  },
}));

import { ShelfScene } from "@/components/lp/omoide/ShelfScene";

describe("class shelves under the workshop timer", () => {
  beforeEach(() => {
    renders.count = 0;
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("does not re-render the 3D shelf wrapper when the workshop advances", async () => {
    render(<ShelfScene embedded locale="ja" />);
    const initial = renders.count;
    expect(initial).toBeGreaterThan(0);

    await act(async () => {
      vi.advanceTimersByTime(950 * 14);
    });

    expect(renders.count).toBe(initial);
  });
});
