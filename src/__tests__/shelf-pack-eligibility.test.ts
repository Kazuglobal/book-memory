// Review 2026-12-02: the free mini-book was hidden whenever the shelf had any
// open seat, even for a participant the redeem route would refuse a seat.
// That participant was left with card payment only.
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAvailableShelfPackSeat: vi.fn(),
  paymentFindFirst: vi.fn(),
  interviewFindMany: vi.fn(),
}));

vi.mock("@/lib/shelfPack", () => ({
  getAvailableShelfPackSeat: mocks.getAvailableShelfPackSeat,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: { findFirst: mocks.paymentFindFirst },
    interview: { findMany: mocks.interviewFindMany },
  },
}));

const SHELF = "clxshelfabcdefghijklm";
const CURRENT = "clxinterviewcurrent12";
const OTHER = "clxinterviewother1234";
const OTHER_SALT = "salt-other";
const SEAT = { plan: "standard", seatsLeft: 2 };

async function cookieHeader(ids: Array<[string, string]>): Promise<string> {
  const { createInterviewOwnerCookie } = await import("@/lib/interviewOwnership");
  return ids
    .map(([id, salt]) => {
      const cookie = createInterviewOwnerCookie(id, salt);
      return `${cookie.name}=${cookie.value}`;
    })
    .join("; ");
}

async function find(cookie: string | null) {
  const { findRedeemableShelfPackSeat } = await import("@/lib/shelfPackEligibility");
  return findRedeemableShelfPackSeat({ shelfId: SHELF, interviewId: CURRENT, cookieHeader: cookie });
}

describe("findRedeemableShelfPackSeat", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns the seat the participant can still use", async () => {
    mocks.getAvailableShelfPackSeat.mockResolvedValue(SEAT);
    mocks.paymentFindFirst.mockResolvedValue(null);
    expect(await find(await cookieHeader([[CURRENT, "salt-current"]]))).toEqual(SEAT);
  });

  it("returns nothing when the shelf has no open seat", async () => {
    mocks.getAvailableShelfPackSeat.mockResolvedValue(null);
    expect(await find(null)).toBeNull();
  });

  it("returns nothing when this interview already spent or holds a seat", async () => {
    mocks.getAvailableShelfPackSeat.mockResolvedValue(SEAT);
    mocks.paymentFindFirst.mockResolvedValue({ id: "pay_seat" });
    expect(await find(null)).toBeNull();
    expect(mocks.paymentFindFirst).toHaveBeenCalledWith({
      where: { interviewId: CURRENT, shelfPackId: { not: null }, status: { in: ["pending", "paid"] } },
      select: { id: true },
    });
  });

  it("returns nothing when this browser already used a seat on this shelf", async () => {
    mocks.getAvailableShelfPackSeat.mockResolvedValue(SEAT);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.interviewFindMany.mockResolvedValue([{ id: OTHER, ownerTokenSalt: OTHER_SALT }]);
    const cookie = await cookieHeader([
      [CURRENT, "salt-current"],
      [OTHER, OTHER_SALT],
    ]);
    expect(await find(cookie)).toBeNull();
  });

  it("ignores a forged cookie for another interview", async () => {
    mocks.getAvailableShelfPackSeat.mockResolvedValue(SEAT);
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.interviewFindMany.mockResolvedValue([{ id: OTHER, ownerTokenSalt: OTHER_SALT }]);
    const cookie = await cookieHeader([[OTHER, "wrong-salt"]]);
    expect(await find(cookie)).toEqual(SEAT);
  });
});
