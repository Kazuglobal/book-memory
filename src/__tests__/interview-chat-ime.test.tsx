// @vitest-environment happy-dom
// UX queue A-1: pressing Enter to confirm a Japanese IME conversion must not
// send the answer. Only a plain Enter (no composition) submits.

import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/test-utils/intl";
import InterviewChat from "@/components/InterviewChat";
import type { TurnData } from "@/types";

const INTERVIEW_ID = "clxinterviewabcdefghij";
const PLACEHOLDER = "一言でもOK。卒業してから今までのことを、そのまま書いてください…";

const firstQuestion: TurnData[] = [
  { id: "turn_1", turnIndex: 0, role: "assistant", content: "最近うれしかったことは？" },
];

function mockSuccessfulSend() {
  return vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        success: true,
        data: {
          userTurn: { id: "turn_2", turnIndex: 1, role: "user", content: "こんにちは" },
          assistantTurn: null,
          isComplete: false,
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    )
  );
}

function renderChat() {
  renderWithIntl(
    <InterviewChat
      interviewId={INTERVIEW_ID}
      initialTurns={firstQuestion}
      initialStatus="in_progress"
    />
  );
  return screen.getByPlaceholderText(PLACEHOLDER) as HTMLTextAreaElement;
}

describe("InterviewChat Enter handling (IME)", () => {
  let fetchMock: ReturnType<typeof mockSuccessfulSend>;

  beforeEach(() => {
    fetchMock = mockSuccessfulSend();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("does not send while the IME is composing (isComposing)", () => {
    const textarea = renderChat();
    fireEvent.change(textarea, { target: { value: "こんにちは" } });

    fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not send on the legacy IME keyCode 229", () => {
    const textarea = renderChat();
    fireEvent.change(textarea, { target: { value: "こんにちは" } });

    fireEvent.keyDown(textarea, { key: "Enter", keyCode: 229 });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends on a plain Enter", () => {
    const textarea = renderChat();
    fireEvent.change(textarea, { target: { value: "こんにちは" } });

    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not send on Shift+Enter (newline)", () => {
    const textarea = renderChat();
    fireEvent.change(textarea, { target: { value: "こんにちは" } });

    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the composer focusable during a send and announces a failed send", async () => {
    let finish: ((response: Response) => void) | undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    const textarea = renderChat();
    textarea.focus();
    fireEvent.change(textarea, { target: { value: "こんにちは" } });
    fireEvent.click(screen.getByRole("button", { name: "回答を送信" }));
    expect(textarea.readOnly).toBe(true);
    expect(textarea.disabled).toBe(false);
    expect(document.activeElement).toBe(textarea);
    finish?.(
      new Response(JSON.stringify({ success: false, error: "送信できませんでした" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      })
    );
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("送信できませんでした"));
    expect(textarea.readOnly).toBe(false);
  });
});
