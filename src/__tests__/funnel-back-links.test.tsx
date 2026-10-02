// UX queue A-5: the style / plan steps offer a way back that keeps the
// selected illustration style.

import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const ID = "clxinterviewabcdefghij";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  bookFindFirst: vi.fn(),
  canEditInterviewById: vi.fn(),
  getAvailableShelfPackSeat: vi.fn(),
  styleSelectorProps: vi.fn(),
}));

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: { findUnique: mocks.interviewFindUnique },
    book: { findFirst: mocks.bookFindFirst },
  },
}));

vi.mock("@/lib/interviewOwnership", () => ({
  canEditInterviewById: mocks.canEditInterviewById,
}));

vi.mock("@/lib/shelfPack", () => ({
  getAvailableShelfPackSeat: mocks.getAvailableShelfPackSeat,
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/components/FunnelSteps", () => ({ default: () => null }));
vi.mock("@/components/PlanSelector", () => ({ default: () => null }));
vi.mock("@/components/CoverPreviewCard", () => ({ default: () => null }));
vi.mock("@/components/PackRedeemCard", () => ({ default: () => null }));
vi.mock("@/components/StyleSelector", () => ({
  default: (props: unknown) => {
    mocks.styleSelectorProps(props);
    return null;
  },
}));

describe("funnel back links", () => {
  afterEach(async () => {
    vi.clearAllMocks();
    (await import("@/test-utils/intlServer")).resetServerTestLocale();
  });

  async function renderStylePage(style?: string) {
    mocks.canEditInterviewById.mockResolvedValue(true);
    mocks.interviewFindUnique.mockResolvedValue({ id: ID, status: "completed" });
    mocks.bookFindFirst.mockResolvedValue(null);
    const Page = (await import("@/app/style-select/[interviewId]/page")).default;
    return renderToStaticMarkup(
      await Page({
        params: Promise.resolve({ interviewId: ID }),
        searchParams: Promise.resolve(style ? { style } : {}),
      })
    );
  }

  it("style step links back to the interview", async () => {
    const markup = await renderStylePage();

    expect(markup).toContain(`href="/interview/${ID}"`);
    expect(markup).toContain("回答を見返す");
  });

  it("style step restores a valid ?style= selection", async () => {
    await renderStylePage("ukiyoe");

    expect(mocks.styleSelectorProps).toHaveBeenCalledWith(
      expect.objectContaining({ interviewId: ID, initialStyle: "ukiyoe" })
    );
  });

  it("style step ignores an invalid ?style= value", async () => {
    await renderStylePage("not-a-style");

    expect(mocks.styleSelectorProps).toHaveBeenCalledWith(
      expect.objectContaining({ initialStyle: null })
    );
  });

  it("plan step links back to the style step keeping the chosen style", async () => {
    mocks.canEditInterviewById.mockResolvedValue(true);
    mocks.interviewFindUnique.mockResolvedValue({
      id: ID,
      status: "completed",
      shelfId: null,
      turns: [],
      previewGeneratedAt: null,
      previewStorageKey: null,
    });
    const Page = (await import("@/app/plan-select/[interviewId]/page")).default;
    const markup = renderToStaticMarkup(
      await Page({
        params: Promise.resolve({ interviewId: ID }),
        searchParams: Promise.resolve({ style: "crayon" }),
      })
    );

    expect(markup).toContain(`href="/style-select/${ID}?style=crayon"`);
    expect(markup).toContain("絵柄を選び直す");
  });

  it("renders English link labels in the en locale", async () => {
    const { setServerTestLocale } = await import("@/test-utils/intlServer");
    setServerTestLocale("en");
    const markup = await renderStylePage();

    expect(markup).toContain("Review your answers");
    expect(markup).not.toContain("回答を見返す");
  });
});
