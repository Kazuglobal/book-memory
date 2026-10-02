import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  bookFindFirst: vi.fn(),
  canEditInterviewById: vi.fn(),
  notFound: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    interview: {
      findUnique: mocks.interviewFindUnique,
    },
    book: {
      findFirst: mocks.bookFindFirst,
    },
  },
}));

vi.mock("@/lib/interviewOwnership", () => ({
  canEditInterviewById: mocks.canEditInterviewById,
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
}));

// The funnel pages read their copy through next-intl's server API; back it with
// the real shipped catalogs (see src/test-utils/intlServer.ts).
vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

vi.mock("@/components/InterviewChat", () => ({
  default: () => React.createElement("div", { "data-testid": "interview-chat" }),
}));

vi.mock("@/components/StyleSelector", () => ({
  default: () => React.createElement("div", { "data-testid": "style-selector" }),
}));

vi.mock("@/components/PlanSelector", () => ({
  default: () => React.createElement("div", { "data-testid": "plan-selector" }),
}));

describe("private interview pages", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("hides /interview/[interviewId] without owner cookie", async () => {
    mocks.canEditInterviewById.mockResolvedValue(false);

    const InterviewPage = (await import("@/app/interview/[interviewId]/page")).default;
    const markup = renderToStaticMarkup(
      await InterviewPage({ params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }) })
    );

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
    expect(markup).not.toContain("data-testid=\"interview-chat\"");
  });

  it("hides /style-select/[interviewId] without owner cookie", async () => {
    mocks.canEditInterviewById.mockResolvedValue(false);

    const StyleSelectPage = (await import("@/app/style-select/[interviewId]/page")).default;
    const markup = renderToStaticMarkup(
      await StyleSelectPage({
        params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
        searchParams: Promise.resolve({}),
      })
    );

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
    expect(markup).not.toContain("data-testid=\"style-selector\"");
  });

  it("hides /plan-select/[interviewId] without owner cookie", async () => {
    mocks.canEditInterviewById.mockResolvedValue(false);

    const PlanSelectPage = (await import("@/app/plan-select/[interviewId]/page")).default;
    const markup = renderToStaticMarkup(
      await PlanSelectPage({
        params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
        searchParams: Promise.resolve({}),
      })
    );

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
    expect(markup).not.toContain("data-testid=\"plan-selector\"");
  });
});
