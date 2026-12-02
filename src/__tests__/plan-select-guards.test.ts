// UX-10: the plan step 404'd for an interview that was not finished (the style
// step sends people back to the interview instead), silently used watercolor
// for a missing or invalid ?style=, and offered a second purchase when the
// interview had already become a book.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const ID = "clxinterviewabcdefghij";

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  bookFindFirst: vi.fn(),
  canEditInterviewById: vi.fn(),
  findRedeemableShelfPackSeat: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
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
vi.mock("@/lib/shelfPackEligibility", () => ({
  findRedeemableShelfPackSeat: mocks.findRedeemableShelfPackSeat,
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: mocks.notFound }));
vi.mock("@/components/FunnelSteps", () => ({ default: () => null }));
vi.mock("@/components/PlanSelector", () => ({ default: () => null }));
vi.mock("@/components/FreeBookCard", () => ({
  default: () => createElement("div", { "data-card": "free" }),
}));
vi.mock("@/components/PackRedeemCard", () => ({
  default: () => createElement("div", { "data-card": "pack" }),
}));
vi.mock("@/components/FunnelBackLink", () => ({ default: () => null }));

async function openPlanStep(style: string | undefined) {
  const Page = (await import("@/app/plan-select/[interviewId]/page")).default;
  return Page({
    params: Promise.resolve({ interviewId: ID }),
    searchParams: Promise.resolve(style ? { style } : {}),
  });
}

describe("plan step guards", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  function givenInterview(status: string) {
    mocks.canEditInterviewById.mockResolvedValue(true);
    mocks.interviewFindUnique.mockResolvedValue({
      id: ID,
      status,
      shelfId: null,
      turns: [],
      previewGeneratedAt: null,
      previewStorageKey: null,
    });
  }

  it("sends an unfinished interview back to the interview instead of a 404", async () => {
    givenInterview("active");
    await expect(openPlanStep("crayon")).rejects.toThrow(`NEXT_REDIRECT /interview/${ID}`);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it.each([undefined, "not-a-style"])("asks for a style first when ?style= is %s", async (style) => {
    givenInterview("completed");
    mocks.bookFindFirst.mockResolvedValue(null);
    await expect(openPlanStep(style)).rejects.toThrow(`NEXT_REDIRECT /style-select/${ID}`);
  });

  it("sends a reader whose interview already became a book to that book", async () => {
    givenInterview("completed");
    mocks.bookFindFirst.mockResolvedValue({ id: "clxbookabcdefghijklmnop" });
    await expect(openPlanStep("crayon")).rejects.toThrow(
      "NEXT_REDIRECT /generate/clxbookabcdefghijklmnop"
    );
  });

  it("still shows the plans for a finished interview with a valid style", async () => {
    givenInterview("completed");
    mocks.bookFindFirst.mockResolvedValue(null);
    await expect(openPlanStep("crayon")).resolves.toBeTruthy();
  });
  it.each([
    ["a prepaid seat is open", { plan: "standard", seatsLeft: 2 }, ["pack"]],
    ["no seat is open, or none this participant may use", null, ["free"]],
  ])("offers only the right card when %s", async (_label, seat, cards) => {
    givenInterview("completed");
    mocks.interviewFindUnique.mockResolvedValue({
      id: ID,
      status: "completed",
      shelfId: "clxshelfabcdefghijklm",
      turns: [],
    });
    mocks.bookFindFirst.mockResolvedValue(null);
    mocks.findRedeemableShelfPackSeat.mockResolvedValue(seat);

    const markup = renderToStaticMarkup(await openPlanStep("crayon"));

    expect([...markup.matchAll(/data-card="(\w+)"/g)].map((m) => m[1])).toEqual(cards);
  });
});
