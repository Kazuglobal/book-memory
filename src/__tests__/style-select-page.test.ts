import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

const mocks = vi.hoisted(() => ({
  interviewFindUnique: vi.fn(),
  bookFindFirst: vi.fn(),
  canEditInterviewById: vi.fn(),
  redirect: vi.fn(),
  notFound: vi.fn(),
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
  redirect: mocks.redirect,
  notFound: mocks.notFound,
}));

vi.mock("@/components/StyleSelector", () => ({
  default: () => null,
}));

describe("style select page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("does not redirect to a failed latest book", async () => {
    mocks.canEditInterviewById.mockResolvedValue(true);
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      status: "completed",
    });
    mocks.bookFindFirst.mockResolvedValue(null);

    const StyleSelectPage = (await import("@/app/style-select/[interviewId]/page")).default;
    await StyleSelectPage({
        params: Promise.resolve({ interviewId: "clxinterviewabcdefghij" }),
        searchParams: Promise.resolve({}),
      });

    expect(mocks.bookFindFirst).toHaveBeenCalledWith({
      where: {
        interviewId: "clxinterviewabcdefghij",
        isLatest: true,
        status: { in: ["generating", "completed", "partial"] },
      },
      orderBy: { createdAt: "desc" },
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
