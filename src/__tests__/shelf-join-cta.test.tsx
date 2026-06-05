// @vitest-environment happy-dom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("ShelfJoinCta", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends a join CTA click engagement event without blocking navigation", async () => {
    const sendBeacon = vi.fn(() => true);
    Object.defineProperty(window.navigator, "sendBeacon", {
      configurable: true,
      value: sendBeacon,
    });

    const ShelfJoinCta = (await import("@/components/ShelfJoinCta")).default;
    render(
      <ShelfJoinCta
        href="/join/550e8400-e29b-41d4-a716-446655440000?from=shelf"
        className="btn-primary"
        shareUuid="660e8400-e29b-41d4-a716-446655440000"
        location="shelf_header"
      >
        この本棚に自分の絵本を追加する
      </ShelfJoinCta>
    );

    fireEvent.click(screen.getByRole("link", { name: "この本棚に自分の絵本を追加する" }));

    expect(sendBeacon).toHaveBeenCalledWith(
      "/api/shelves/engagement",
      expect.any(Blob)
    );
  });
});
