// @vitest-environment happy-dom
// i18n migration coverage for the interview group: InterviewChat (client) and
// /interview/[interviewId] (server page) render through the real ja/en
// catalogs. The ja assertions pin the exact strings the UI shipped with; the
// en tests are the smoke check that the locale switch actually changes copy.

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl, withIntl } from "@/test-utils/intl";
import InterviewChat from "@/components/InterviewChat";
import type { TurnData } from "@/types";

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  canEditInterviewById: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { interview: { findUnique: mocks.interviewFindUnique } },
}));

vi.mock("@/lib/interviewOwnership", () => ({
  canEditInterviewById: mocks.canEditInterviewById,
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: vi.fn(),
}));

// Owned by the funnel namespace group — its own tests cover the labels.
vi.mock("@/components/FunnelSteps", () => ({
  default: () => React.createElement("div", { "data-testid": "funnel-steps" }),
}));

const INTERVIEW_ID = "clxinterviewabcdefghij";

const firstQuestion: TurnData[] = [
  { id: "turn_1", turnIndex: 0, role: "assistant", content: "最近うれしかったことは？" },
];

describe("InterviewChat i18n", () => {
  afterEach(async () => {
    cleanup();
    vi.clearAllMocks();
    (await import("@/test-utils/intlServer")).resetServerTestLocale();
  });

  it("renders the shipped Japanese strings by default", () => {
    renderWithIntl(
      <InterviewChat
        interviewId={INTERVIEW_ID}
        initialTurns={firstQuestion}
        initialStatus="in_progress"
      />
    );

    expect(screen.getByText("質問")).toBeTruthy();
    expect(
      screen.getByText("基本は5問・約3分。あと5問、一言の答えでも大丈夫です")
    ).toBeTruthy();
    expect(
      screen.getByPlaceholderText("一言でもOK。卒業してから今までのことを、そのまま書いてください…")
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "回答を送信" })).toBeTruthy();
  });

  it("renders the Japanese completion card when the interview is done", () => {
    renderWithIntl(
      <InterviewChat
        interviewId={INTERVIEW_ID}
        initialTurns={firstQuestion}
        initialStatus="completed"
      />
    );

    expect(screen.getByText("準備が整いました")).toBeTruthy();
    expect(screen.getByText("物語の種がそろいました")).toBeTruthy();
    expect(screen.getByText("絵本のスタイルを選ぶ")).toBeTruthy();
  });

  it("renders English copy in the en locale (smoke)", () => {
    const { container } = renderWithIntl(
      <InterviewChat
        interviewId={INTERVIEW_ID}
        initialTurns={firstQuestion}
        initialStatus="in_progress"
      />,
      { locale: "en" }
    );

    expect(screen.getByText("Question")).toBeTruthy();
    expect(
      screen.getByText(
        "Just 5 basic questions — about 3 minutes. 5 more questions to go, and a one-line answer is perfectly fine"
      )
    ).toBeTruthy();
    expect(
      screen.getByPlaceholderText(
        "A single line is fine. Just write about your life since graduation…"
      )
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send your answer" })).toBeTruthy();
    // The one Japanese string left is the mock question text supplied as data.
    expect(container.innerHTML).not.toContain("質問");
    expect(container.innerHTML).not.toContain("大丈夫");
  });
});

describe("/interview/[interviewId] page i18n", () => {
  afterEach(async () => {
    cleanup();
    vi.clearAllMocks();
    (await import("@/test-utils/intlServer")).resetServerTestLocale();
  });

  async function renderPage(locale: "ja" | "en"): Promise<string> {
    const { setServerTestLocale } = await import("@/test-utils/intlServer");
    setServerTestLocale(locale);

    mocks.canEditInterviewById.mockResolvedValue(true);
    mocks.interviewFindUnique.mockResolvedValue({
      id: INTERVIEW_ID,
      status: "in_progress",
      turns: [
        { id: "turn_1", turnIndex: 0, role: "assistant", content: "最初の質問です" },
      ],
    });

    const { default: InterviewPage } = await import(
      "@/app/interview/[interviewId]/page"
    );
    const tree = await InterviewPage({
      params: Promise.resolve({ interviewId: INTERVIEW_ID }),
    });
    return renderToStaticMarkup(withIntl(tree, { locale }));
  }

  it("renders the Japanese intro and an unprefixed privacy link", async () => {
    const markup = await renderPage("ja");

    expect(markup).toContain("インタビュー");
    expect(markup).toContain("卒業してからの歩みを");
    expect(markup).toContain('<span class="whitespace-nowrap">絵本にしよう</span>');
    expect(markup).toContain(
      "卒業してからどんな人生をたどってきたか、いまは何をしているか。久しぶりに会った友達に話すように、気軽に教えてください。基本は5問・約3分です。"
    );
    expect(markup).toContain('href="/legal/privacy"');
    expect(markup).toContain("プライバシーポリシー");
  });

  it("renders the English intro and the /en privacy link (smoke)", async () => {
    const markup = await renderPage("en");

    expect(markup).toContain("Interview");
    expect(markup).toContain("into a memory book");
    expect(markup).toContain('href="/en/legal/privacy"');
    expect(markup).toContain("Privacy Policy");
    expect(markup).not.toContain("プライバシーポリシー");
  });
});
