// @vitest-environment happy-dom
// Review 2026-12-02: when the Turnstile script was blocked the card showed an
// empty box and a dead button, with nothing to say why.
import React, { useEffect } from "react";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test-utils/intl";
import FreeBookCard from "@/components/FreeBookCard";

const script = vi.hoisted(() => ({
  props: null as null | { onError?: (error: Error) => void; onReady?: () => void },
}));

vi.mock("next/script", () => ({
  default: function ScriptStub(props: { onError?: (error: Error) => void; onReady?: () => void }) {
    useEffect(() => {
      script.props = props;
    });
    return null;
  },
}));

const LOAD_ERROR = /確認ウィジェットの読み込みに失敗しました/;

function renderCard() {
  renderWithIntl(
    <FreeBookCard
      interviewId="clxinterviewabcdefghij"
      illustrationStyle="watercolor"
      turnstileSiteKey="0x4AAAAAAAtestSiteKey"
    />
  );
}

describe("FreeBookCard when Turnstile cannot load", () => {
  beforeEach(() => {
    script.props = null;
    delete window.turnstile;
  });

  afterEach(() => {
    cleanup();
    delete window.turnstile;
  });

  it("says so when the script is blocked", () => {
    renderCard();
    expect(screen.queryByRole("alert")).toBeNull();

    act(() => script.props?.onError?.(new Error("blocked")));

    expect(screen.getByRole("alert").textContent).toMatch(LOAD_ERROR);
  });

  it("drops the message once the widget hands over a token", () => {
    let widget: { callback: (token: string) => void; "error-callback"?: () => void } | null = null;
    window.turnstile = {
      render: (_container, options) => {
        widget = options;
        return "widget-1";
      },
      reset: vi.fn(),
    };
    renderCard();

    act(() => widget?.["error-callback"]?.());
    expect(screen.getByRole("alert").textContent).toMatch(LOAD_ERROR);

    act(() => widget?.callback("token-1"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
