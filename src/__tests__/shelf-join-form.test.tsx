// @vitest-environment happy-dom
import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test-utils/intl";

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
    window.history.replaceState(
      null,
      "",
      "/join/550e8400-e29b-41d4-a716-446655440000?from=shelf",
    );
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
      })),
    );

    const ShelfJoinForm = (await import("@/components/ShelfJoinForm")).default;
    renderWithIntl(
      <ShelfJoinForm
        shelfName="同期会 2026"
        joinToken="550e8400-e29b-41d4-a716-446655440000"
      />,
    );

    expect(screen.getByText(/同じブラウザで完成まで続けてください/)).toBeTruthy();
    expect(screen.getByText(/個別決済した絵本だけ/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "購入済みの絵本を復元する" }).getAttribute("href")).toBe("/recover");
    expect(screen.getByText(/完成した絵本は本棚のURLを知る人に公開/)).toBeTruthy();
    expect(screen.getAllByText("公開範囲とAI処理について詳しく").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("表示する名前"), {
      target: { value: "山田太郎" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /本棚に公開される/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));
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

  // UX-04: the button used to come back while the interview page was still
  // loading, so a second press created a second interview (and a Gemini call).
  it("keeps the join button disabled while it moves to the interview", async () => {
    const fetchMock = vi.fn(async () => ({
      json: async () => ({ success: true, data: { interviewId: "interview_1" } }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const ShelfJoinForm = (await import("@/components/ShelfJoinForm")).default;
    const { container } = renderWithIntl(
      <ShelfJoinForm
        shelfName="同期会 2026"
        joinToken="550e8400-e29b-41d4-a716-446655440000"
      />,
    );
    fireEvent.change(screen.getByLabelText("表示する名前"), {
      target: { value: "山田太郎" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /本棚に公開される/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));
    const form = container.querySelector("form")!;

    fireEvent.submit(form);
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/interview/interview_1"));

    const submit = container.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.submit(form);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("lets the reader try again after a failed join", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ json: async () => ({ success: false, error: "参加できませんでした" }) })),
    );

    const ShelfJoinForm = (await import("@/components/ShelfJoinForm")).default;
    const { container } = renderWithIntl(
      <ShelfJoinForm
        shelfName="同期会 2026"
        joinToken="550e8400-e29b-41d4-a716-446655440000"
      />,
    );
    fireEvent.change(screen.getByLabelText("表示する名前"), {
      target: { value: "山田太郎" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /本棚に公開される/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));
    fireEvent.submit(container.querySelector("form")!);

    expect(await screen.findByText("参加できませんでした")).toBeTruthy();
    const submit = container.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
  });

  it("requires explicit consent to shelf publication before joining (audit M-1)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const ShelfJoinForm = (await import("@/components/ShelfJoinForm")).default;
    renderWithIntl(
      <ShelfJoinForm
        shelfName="同期会 2026"
        joinToken="550e8400-e29b-41d4-a716-446655440000"
      />,
    );

    expect(screen.getByText(/本棚を見られる人/)).toBeTruthy();
    expect(screen.getByText(/外部AIサービスで処理/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("表示する名前"), {
      target: { value: "山田太郎" },
    });

    const submit = screen.getByRole("button", {
      name: "この名前で参加する",
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: /本棚に公開される/ }));
    // Publication consent alone is not enough: the terms (18+) are required too.
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));
    expect(submit.disabled).toBe(false);
  });

  it("renders the English catalog when the locale is en", async () => {
    const ShelfJoinForm = (await import("@/components/ShelfJoinForm")).default;
    renderWithIntl(
      <ShelfJoinForm
        shelfName="Class of 2026"
        joinToken="550e8400-e29b-41d4-a716-446655440000"
      />,
      { locale: "en" },
    );

    expect(screen.getByLabelText("Display name")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Join with this name" }),
    ).toBeTruthy();
    // The privacy link follows the locale to the mirrored /en route.
    const privacyLink = screen.getByRole("link", { name: "Privacy Policy" });
    expect(privacyLink.getAttribute("href")).toBe("/en/legal/privacy");
    const termsLink = screen.getByRole("link", { name: "Terms of Service" });
    expect(termsLink.getAttribute("href")).toBe("/en/legal/terms");
  });
});
