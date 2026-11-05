// @vitest-environment happy-dom
// UX-12 / UX-R04 / UX-19: the interview screen had an unnamed answer box, a
// conversation that was neither announced nor keyboard-scrollable, a "finish
// now" button that worked mid-request, no focus move when a confirm box or
// the completion card replaced the input, and lost the typed draft when the
// tab was discarded (e.g. after switching to LINE on iOS).
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test-utils/intl";
import InterviewChat from "@/components/InterviewChat";
import type { TurnData } from "@/types";

const INTERVIEW_ID = "clxinterviewabcdefghij";
const DRAFT_KEY = `ehon_interview_draft_${INTERVIEW_ID}`;

const threeAnswers: TurnData[] = [
  { id: "t0", turnIndex: 0, role: "assistant", content: "質問1" },
  { id: "t1", turnIndex: 1, role: "user", content: "回答1" },
  { id: "t2", turnIndex: 2, role: "assistant", content: "質問2" },
  { id: "t3", turnIndex: 3, role: "user", content: "回答2" },
  { id: "t4", turnIndex: 4, role: "assistant", content: "質問3" },
  { id: "t5", turnIndex: 5, role: "user", content: "回答3" },
  { id: "t6", turnIndex: 6, role: "assistant", content: "質問4" },
];

function renderChat(turns: TurnData[] = threeAnswers) {
  return renderWithIntl(
    <InterviewChat interviewId={INTERVIEW_ID} initialTurns={turns} initialStatus="active" />
  );
}

describe("InterviewChat accessibility and drafts", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("names the answer box and exposes the conversation as a focusable log", () => {
    renderChat();
    expect(screen.getByRole("textbox", { name: "あなたの回答" })).toBeTruthy();
    const log = screen.getByRole("log", { name: "インタビューのやりとり" });
    expect(log.getAttribute("tabindex")).toBe("0");
  });

  it("disables 'finish now' while an answer is being sent", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    renderChat();
    fireEvent.change(screen.getByRole("textbox", { name: "あなたの回答" }), {
      target: { value: "四つ目の回答" },
    });
    fireEvent.click(screen.getByRole("button", { name: "回答を送信" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "このへんで絵本にする" })).toHaveProperty(
        "disabled",
        true
      )
    );
  });

  it("moves focus into the confirm box when it opens", () => {
    renderChat();
    fireEvent.click(screen.getByRole("button", { name: "このへんで絵本にする" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "絵本にする" }));
  });

  it("restores a typed draft and forgets it once the answer is sent", async () => {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ answered: 3, text: "書きかけの回答" }));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              userTurn: { id: "t7", turnIndex: 7, role: "user", content: "書きかけの回答" },
              assistantTurn: null,
              isComplete: false,
            },
          }),
          { headers: { "content-type": "application/json" } }
        )
      )
    );
    renderChat();

    const box = screen.getByRole("textbox", { name: "あなたの回答" }) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe("書きかけの回答"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "回答を送信" }));
    });
    await waitFor(() => expect(window.sessionStorage.getItem(DRAFT_KEY)).toBeNull());
  });

  it("saves the draft as the reader types, with the question it answers", () => {
    renderChat();
    fireEvent.change(screen.getByRole("textbox", { name: "あなたの回答" }), {
      target: { value: "途中まで" },
    });
    expect(JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "null")).toEqual({
      answered: 3,
      text: "途中まで",
    });
  });

  // Adversarial review (2026-10-27): when the server saved the answer but the
  // reply never arrived, the reloaded page restored it as a draft and the
  // reader sent the same answer twice.
  it("does not restore a draft whose answer the server already holds", () => {
    // Typed while 2 answers existed; the server now has the third.
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ answered: 2, text: "回答3" }));
    renderChat();
    expect(
      (screen.getByRole("textbox", { name: "あなたの回答" }) as HTMLTextAreaElement).value
    ).toBe("");
    expect(window.sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  // Second review (2026-10-27): comparing the text dropped a real draft that
  // happened to repeat the previous answer ("はい" twice).
  it("restores a draft for the next question even when it repeats the previous answer", async () => {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ answered: 3, text: "回答3" }));
    renderChat();
    const box = screen.getByRole("textbox", { name: "あなたの回答" }) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe("回答3"));
  });

  it("still restores a draft saved by the previous version (plain text)", async () => {
    window.sessionStorage.setItem(DRAFT_KEY, "前の形式の下書き");
    renderChat();
    const box = screen.getByRole("textbox", { name: "あなたの回答" }) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe("前の形式の下書き"));
  });

  // A plain-text draft has no answer count: fall back to the text check.
  it("drops a previous-version draft that the server already holds as the last answer", () => {
    window.sessionStorage.setItem(DRAFT_KEY, " 回答3 ");
    renderChat();
    expect(
      (screen.getByRole("textbox", { name: "あなたの回答" }) as HTMLTextAreaElement).value
    ).toBe("");
    expect(window.sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  // The interview screen kept its own reader that called an HTML error page
  // a network error (UX-06 fixed every other screen).
  it("reports a server error page as a failed send, not as a network problem", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>502</html>", { status: 502, headers: { "content-type": "text/html" } }))
    );
    renderChat();
    fireEvent.change(screen.getByRole("textbox", { name: "あなたの回答" }), {
      target: { value: "四つ目の回答" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "回答を送信" }));
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("送信に失敗しました");
    expect(alert.textContent).not.toContain("通信");
  });
});
