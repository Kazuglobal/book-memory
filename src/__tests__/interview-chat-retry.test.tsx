// @vitest-environment happy-dom
// SUX-01: a resend after a failed or lost reply saved the same answer twice,
// and a reader who reloaded after such a failure faced an answer box with no
// question left to answer.
import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test-utils/intl";
import InterviewChat from "@/components/InterviewChat";
import type { TurnData } from "@/types";

const INTERVIEW_ID = "clxinterviewabcdefghij";

const oneQuestion: TurnData[] = [{ id: "t0", turnIndex: 0, role: "assistant", content: "質問1" }];

const answerWithoutNextQuestion: TurnData[] = [
  ...oneQuestion,
  { id: "t1", turnIndex: 1, role: "user", content: "校庭の桜" },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function sentBodies(fetchMock: ReturnType<typeof vi.fn>): unknown[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
}

function renderChat(turns: TurnData[]) {
  return renderWithIntl(
    <InterviewChat interviewId={INTERVIEW_ID} initialTurns={turns} initialStatus="active" />
  );
}

describe("InterviewChat answer retries", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("tells the server which question the answer belongs to, also on a resend", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ success: false, error: "サーバーエラー" }, 500))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            userTurn: { id: "t1", turnIndex: 1, role: "user", content: "校庭の桜" },
            assistantTurn: { id: "t2", turnIndex: 2, role: "assistant", content: "質問2" },
            isComplete: false,
          },
        })
      );
    vi.stubGlobal("fetch", fetchMock);
    renderChat(oneQuestion);

    fireEvent.change(screen.getByRole("textbox", { name: "あなたの回答" }), {
      target: { value: "校庭の桜" },
    });
    fireEvent.click(screen.getByRole("button", { name: "回答を送信" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("サーバーエラー"));

    fireEvent.click(screen.getByRole("button", { name: "回答を送信" }));
    await waitFor(() => expect(screen.getByText("質問2")).toBeTruthy());

    expect(sentBodies(fetchMock)).toEqual([
      { content: "校庭の桜", turnIndex: 1 },
      { content: "校庭の桜", turnIndex: 1 },
    ]);
    expect(screen.getAllByText("校庭の桜")).toHaveLength(1);
  });

  it("offers to fetch the next question when the saved answer has none", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          userTurn: { id: "t1", turnIndex: 1, role: "user", content: "校庭の桜" },
          assistantTurn: { id: "t2", turnIndex: 2, role: "assistant", content: "質問2" },
          isComplete: false,
        },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    renderChat(answerWithoutNextQuestion);

    // Nothing to answer yet: the answer box would only invite a stray answer.
    expect(screen.queryByRole("textbox", { name: "あなたの回答" })).toBeNull();
    expect(screen.getByText("回答は保存されています。次の質問をまだお届けできていません。")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "次の質問を受け取る" }));
    await waitFor(() => expect(screen.getByText("質問2")).toBeTruthy());

    expect(sentBodies(fetchMock)).toEqual([{ content: "校庭の桜", turnIndex: 1 }]);
    expect(screen.getAllByText("校庭の桜")).toHaveLength(1);
    // The button is gone: focus follows to the answer box that replaced it,
    // not back to the top of the page.
    const box = screen.getByRole("textbox", { name: "あなたの回答" });
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it("keeps the offer and shows the error when the next question fails again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ success: false, error: "本日のAI利用上限に達しました" }, 503))
    );
    renderChat(answerWithoutNextQuestion);

    fireEvent.click(screen.getByRole("button", { name: "次の質問を受け取る" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("本日のAI利用上限に達しました")
    );
    expect(screen.getByRole("button", { name: "次の質問を受け取る" })).toHaveProperty("disabled", false);
  });
});
