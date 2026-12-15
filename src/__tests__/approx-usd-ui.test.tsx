// @vitest-environment happy-dom
// English pricing screens show an approximate dollar amount beside each yen
// price; Japanese screens never ask for the rate.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import PlanSelector from "@/components/PlanSelector";
import { PlanPicker } from "@/components/lp/omoide/Pricing";
import { OMOIDE_COPY } from "@/components/lp/omoide/copy";
import { resetUsdPerJpyForTests } from "@/hooks/useUsdPerJpy";

const baseProps = {
  interviewId: "clxinterviewabcdefghij",
  illustrationStyle: "watercolor",
  answerCount: 5,
};

function mockRate(data: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ success: true, data }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("approximate USD prices", () => {
  beforeEach(() => {
    resetUsdPerJpyForTests();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("adds dollar estimates and the yen note to the English plan selector", async () => {
    const fetchMock = mockRate({ usdPerJpy: 0.0065, date: "2026-12-12" });
    renderWithIntl(<PlanSelector {...baseProps} />, { locale: "en" });

    expect(await screen.findByText("≈ $6.37")).toBeTruthy(); // Standard ¥980
    expect(screen.getByText("≈ $4.42")).toBeTruthy(); // Light ¥680
    expect(screen.getByTestId("jpy-note").textContent).toContain("Japanese yen (JPY)");
    expect(screen.getByTestId("jpy-note").textContent).toContain("December 12, 2026");
    expect(fetchMock).toHaveBeenCalledWith("/api/fx-rate", expect.anything());
  });

  it("keeps the yen note but no dollar amounts when the rate is unavailable", async () => {
    const fetchMock = mockRate(null);
    renderWithIntl(<PlanSelector {...baseProps} />, { locale: "en" });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryAllByTestId("approx-usd")).toHaveLength(0);
    expect(screen.getByTestId("jpy-note").textContent).toContain("Japanese yen (JPY)");
    expect(screen.getByTestId("jpy-note").textContent).not.toContain("European Central Bank");
  });

  it("does not fetch a rate or add notes on Japanese screens", () => {
    const fetchMock = mockRate({ usdPerJpy: 0.0065, date: "2026-12-12" });
    renderWithIntl(<PlanSelector {...baseProps} />);
    render(<PlanPicker copy={OMOIDE_COPY.ja} ctaHref="/shelf/new" />);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("jpy-note")).toBeNull();
    expect(screen.queryByTestId("approx-usd-note")).toBeNull();
  });

  it("adds dollar estimates to the English landing page pricing", async () => {
    mockRate({ usdPerJpy: 0.0065, date: "2026-12-12" });
    render(<PlanPicker copy={OMOIDE_COPY.en} ctaHref="/shelf/new" />);

    expect((await screen.findAllByText("≈ $6.37")).length).toBeGreaterThan(0);
    expect(screen.getByTestId("approx-usd-note").textContent).toContain(
      "European Central Bank rate for December 12, 2026"
    );
  });
});
