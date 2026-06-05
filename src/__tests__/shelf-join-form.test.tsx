// @vitest-environment happy-dom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  trackShelfEngagement: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mocks.push,
  }),
}));

vi.mock("@/components/ShelfJoinCta", () => ({
  trackShelfEngagement: mocks.trackShelfEngagement,
}));

describe("ShelfJoinForm", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
  });

  it("tracks interview start after creating a shelf-linked interview", async () => {
    window.history.replaceState(null, "", "/join/550e8400-e29b-41d4-a716-446655440000?from=shelf");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        json: async () => ({
          success: true,
          data: {
            interviewId: "interview_1",
            firstQuestion: "最初の質問",
          },
        }),
      }))
    );

    const ShelfJoinForm = (await import("@/components/ShelfJoinForm")).default;
    render(
      <ShelfJoinForm
        shelfName="同期会 2026"
        joinToken="550e8400-e29b-41d4-a716-446655440000"
      />
    );

    fireEvent.change(screen.getByLabelText("表示する名前"), {
      target: { value: "山田太郎" },
    });
    fireEvent.click(screen.getByRole("button", { name: "この名前で参加する" }));

    await waitFor(() => {
      expect(mocks.trackShelfEngagement).toHaveBeenCalledWith({
        eventType: "interview_started",
        joinToken: "550e8400-e29b-41d4-a716-446655440000",
        location: "join_form",
        source: "shelf",
      });
    });
    expect(mocks.push).toHaveBeenCalledWith("/interview/interview_1");
  });
});
