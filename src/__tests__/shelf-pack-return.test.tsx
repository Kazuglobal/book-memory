// @vitest-environment happy-dom
// F-1: after Stripe returns the organizer to ?pack=success, the panel polls the
// server-rendered pack list (router.refresh every 3s) until the newest pack is
// paid, blocking a second purchase meanwhile. The local-D1 e2e cannot exercise
// the refresh itself (two local processes would share one SQLite file), so the
// polling contract is pinned here.
import React from "react";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl, withIntl } from "@/test-utils/intl";
import ShelfPackPanel, { type ShelfPackSummary } from "@/components/ShelfPackPanel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
}));

const pack = (status: "pending" | "paid"): ShelfPackSummary => ({
  id: "pack_1",
  plan: "light",
  seatsTotal: 2,
  seatsUsed: 0,
  status,
});

describe("ShelfPackPanel purchase return polling (F-1)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/shelf/abc?pack=success");
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    refresh.mockClear();
    window.history.replaceState(null, "", "/");
  });

  it("refreshes every 3s while the pack is pending, then shows confirmed once it is paid", async () => {
    const view = renderWithIntl(<ShelfPackPanel shelfId="shelf_1" packs={[pack("pending")]} />);
    await act(async () => {});

    expect(screen.getByText(/お支払いを確認しています/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /人分をまとめて支払う/ }) as HTMLButtonElement).disabled,
    ).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(refresh).toHaveBeenCalledTimes(2);

    // The refreshed server props now carry the paid pack.
    view.rerender(withIntl(<ShelfPackPanel shelfId="shelf_1" packs={[pack("paid")]} />));
    await act(async () => {});

    expect(screen.getByText(/お支払いが完了しました/)).toBeTruthy();
    expect(window.location.search).toBe("");

    await act(async () => {
      vi.advanceTimersByTime(9000);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
