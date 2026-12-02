// @vitest-environment happy-dom
import React, { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSubmitLock } from "@/hooks/useSubmitLock";

function Harness({ onSubmit }: { onSubmit: (token: number) => void }) {
  const { submitting, acquire, release } = useSubmitLock();
  const tokensRef = useRef<number[]>([]);
  return (
    <div>
      <span data-testid="state">{submitting ? "locked" : "idle"}</span>
      <button
        type="button"
        data-testid="submit"
        onClick={() => {
          const token = acquire();
          if (!token) return;
          tokensRef.current.push(token);
          onSubmit(token);
        }}
      >
        Submit
      </button>
      <button
        type="button"
        data-testid="release-latest"
        onClick={() => release(tokensRef.current[tokensRef.current.length - 1])}
      >
        Release Latest
      </button>
      <button
        type="button"
        data-testid="release-first"
        onClick={() => release(tokensRef.current[0])}
      >
        Release First
      </button>
    </div>
  );
}

describe("useSubmitLock (AR-P3)", () => {
  afterEach(() => {
    cleanup();
  });

  it("blocks a synchronous second press in the same frame before React re-renders", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);

    const btn = screen.getByTestId("submit");
    act(() => {
      btn.click();
      btn.click();
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("state").textContent).toBe("locked");

    fireEvent.click(screen.getByTestId("release-latest"));
    expect(screen.getByTestId("state").textContent).toBe("idle");

    fireEvent.click(btn);
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("releases the lock when restored from bfcache (pageshow with persisted=true)", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);

    fireEvent.click(screen.getByTestId("submit"));
    expect(screen.getByTestId("state").textContent).toBe("locked");

    // Non-persisted pageshow does not release an active lock.
    act(() => {
      const normalEvent = new Event("pageshow") as PageTransitionEvent;
      Object.defineProperty(normalEvent, "persisted", { value: false });
      window.dispatchEvent(normalEvent);
    });
    expect(screen.getByTestId("state").textContent).toBe("locked");

    // bfcache restore releases the lock so the user can retry after Back.
    act(() => {
      const bfcacheEvent = new Event("pageshow") as PageTransitionEvent;
      Object.defineProperty(bfcacheEvent, "persisted", { value: true });
      window.dispatchEvent(bfcacheEvent);
    });
    expect(screen.getByTestId("state").textContent).toBe("idle");

    fireEvent.click(screen.getByTestId("submit"));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("ignores a stale release(token) from an earlier attempt after bfcache restore and re-acquire", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);

    // First submission acquires token #1.
    fireEvent.click(screen.getByTestId("submit"));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    // bfcache restores and releases; user starts a second submission (token #2).
    act(() => {
      const bfcacheEvent = new Event("pageshow") as PageTransitionEvent;
      Object.defineProperty(bfcacheEvent, "persisted", { value: true });
      window.dispatchEvent(bfcacheEvent);
    });
    fireEvent.click(screen.getByTestId("submit"));
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("state").textContent).toBe("locked");

    // Late catch/release from attempt #1 must NOT unlock attempt #2.
    fireEvent.click(screen.getByTestId("release-first"));
    expect(screen.getByTestId("state").textContent).toBe("locked");

    fireEvent.click(screen.getByTestId("submit"));
    expect(onSubmit).toHaveBeenCalledTimes(2);

    // Releasing attempt #2 unlocks cleanly.
    fireEvent.click(screen.getByTestId("release-latest"));
    expect(screen.getByTestId("state").textContent).toBe("idle");
  });
});
