import type { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindFirst: vi.fn(),
  bookFindUnique: vi.fn(),
  interviewFindUnique: vi.fn(),
  shelfFindUnique: vi.fn(),
  createShelfOwnerCookie: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
  createBookOwnerCookie: vi.fn(),
  createInterviewOwnerCookie: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findFirst: mocks.paymentFindFirst,
    },
    book: {
      findUnique: mocks.bookFindUnique,
    },
    interview: {
      findUnique: mocks.interviewFindUnique,
    },
    shelf: {
      findUnique: mocks.shelfFindUnique,
    },
  },
}));

vi.mock("@/lib/shelfOwnership", () => ({
  createShelfOwnerCookie: mocks.createShelfOwnerCookie,
}));

vi.mock("@/lib/interviewOwnership", () => ({
  createInterviewOwnerCookie: mocks.createInterviewOwnerCookie,
}));

vi.mock("@/lib/processPayment", () => ({
  processPaymentAndGenerateBook: mocks.processPaymentAndGenerateBook,
}));

vi.mock("@/lib/bookOwnership", () => ({
  createBookOwnerCookie: mocks.createBookOwnerCookie,
}));

function nextRequest(url: string, init?: RequestInit): NextRequest {
  const request = new Request(url, init) as NextRequest;
  Object.defineProperty(request, "nextUrl", {
    value: new URL(url),
  });
  return request;
}

const INTERVIEW_ID = "cinterview123456789012";
const BOOK_ID = "cbookowner1234567890123";

describe("dev simulate payment route", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("404s outside local development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { POST } = await import("@/app/api/dev/simulate-payment/route");

    const response = await POST(
      nextRequest("https://app.example.com/api/dev/simulate-payment", {
        method: "POST",
        body: JSON.stringify({ interviewId: INTERVIEW_ID }),
      })
    );

    expect(response.status).toBe(404);
    expect(mocks.paymentFindFirst).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("rejects cross-origin POST requests in local development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { POST } = await import("@/app/api/dev/simulate-payment/route");

    const response = await POST(
      nextRequest("http://localhost:3000/api/dev/simulate-payment", {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: JSON.stringify({ interviewId: INTERVIEW_ID }),
      })
    );

    expect(response.status).toBe(403);
    expect(mocks.paymentFindFirst).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("processes the latest pending payment in local development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mocks.paymentFindFirst.mockResolvedValue({
      id: "pay_1",
      interviewId: INTERVIEW_ID,
      illustrationStyle: "storybook",
      plan: "standard",
      pageCount: 8,
      type: "initial",
      sourceBookId: null,
    });
    mocks.processPaymentAndGenerateBook.mockResolvedValue(BOOK_ID);
    const { POST } = await import("@/app/api/dev/simulate-payment/route");

    const response = await POST(
      nextRequest("http://127.0.0.1:3103/api/dev/simulate-payment", {
        method: "POST",
        headers: { origin: "http://127.0.0.1:3103" },
        body: JSON.stringify({ interviewId: INTERVIEW_ID }),
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { bookId: BOOK_ID, paymentId: "pay_1" } });
    expect(mocks.paymentFindFirst).toHaveBeenCalledWith({
      where: { interviewId: INTERVIEW_ID, status: "pending" },
      orderBy: { createdAt: "desc" },
    });
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay_1",
        interviewId: INTERVIEW_ID,
        plan: "standard",
        pageCount: 8,
        type: "initial",
      })
    );
  });

  it("claims a generated book only on loopback development requests", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mocks.bookFindUnique.mockResolvedValue({
      id: BOOK_ID,
      ownerTokenSalt: "book_salt",
    });
    mocks.createBookOwnerCookie.mockReturnValue({
      name: "ehon_owner",
      value: "owner-cookie",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 1 },
    });
    const { GET } = await import("@/app/api/dev/simulate-payment/route");

    const response = await GET(
      nextRequest(`http://localhost:3000/api/dev/simulate-payment?claim=${BOOK_ID}`)
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`http://localhost:3000/generate/${BOOK_ID}`);
    expect(response.headers.get("set-cookie")).toContain("ehon_owner=owner-cookie");
  });

  it("claims an interview and enters the funnel on loopback development requests", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mocks.interviewFindUnique.mockResolvedValue({
      id: INTERVIEW_ID,
      ownerTokenSalt: "interview_salt",
    });
    mocks.createInterviewOwnerCookie.mockReturnValue({
      name: "ehon_interview",
      value: "interview-cookie",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 1 },
    });
    const { GET } = await import("@/app/api/dev/simulate-payment/route");

    const response = await GET(
      nextRequest(`http://localhost:3100/api/dev/simulate-payment?interview=${INTERVIEW_ID}`)
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `http://localhost:3100/style-select/${INTERVIEW_ID}`
    );
    expect(response.headers.get("set-cookie")).toContain("ehon_interview=interview-cookie");
    expect(mocks.createInterviewOwnerCookie).toHaveBeenCalledWith(INTERVIEW_ID, "interview_salt");
  });

  it("never claims an interview outside local development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { GET } = await import("@/app/api/dev/simulate-payment/route");

    const response = await GET(
      nextRequest(`https://app.example.com/api/dev/simulate-payment?interview=${INTERVIEW_ID}`)
    );

    expect(response.status).toBe(404);
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
    expect(mocks.createInterviewOwnerCookie).not.toHaveBeenCalled();
  });

  it("claims a shelf as its organizer on loopback development requests", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const SHELF_ID = "cshelfowner12345678901";
    mocks.shelfFindUnique.mockResolvedValue({
      id: SHELF_ID,
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      ownerTokenSalt: "shelf_salt",
    });
    mocks.createShelfOwnerCookie.mockReturnValue({
      name: "ehon_shelf",
      value: "shelf-cookie",
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 1 },
    });
    const { GET } = await import("@/app/api/dev/simulate-payment/route");

    const response = await GET(
      nextRequest(`http://localhost:3100/api/dev/simulate-payment?shelf=${SHELF_ID}`)
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3100/shelf/660e8400-e29b-41d4-a716-446655440000"
    );
    expect(response.headers.get("set-cookie")).toContain("ehon_shelf=shelf-cookie");
  });

  it("never claims a shelf outside local development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { GET } = await import("@/app/api/dev/simulate-payment/route");

    const response = await GET(
      nextRequest("https://app.example.com/api/dev/simulate-payment?shelf=cshelfowner12345678901")
    );

    expect(response.status).toBe(404);
    expect(mocks.shelfFindUnique).not.toHaveBeenCalled();
  });

  it("rejects a malformed interview id", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { GET } = await import("@/app/api/dev/simulate-payment/route");

    const response = await GET(
      nextRequest("http://localhost:3100/api/dev/simulate-payment?interview=not-an-id")
    );

    expect(response.status).toBe(400);
    expect(mocks.interviewFindUnique).not.toHaveBeenCalled();
  });
});
