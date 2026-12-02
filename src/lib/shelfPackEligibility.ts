import { prisma } from "./prisma";
import {
  parseOwnedInterviewCookieHeader,
  verifyInterviewOwnerToken,
} from "./interviewOwnership";
import { getAvailableShelfPackSeat, type ShelfPackSeatAvailability } from "./shelfPack";

type OwnedInterviewCookie = { interviewId: string; value: string };

// S-M1: enforce "at most one prepaid shelf-pack seat per participant (browser)
// per shelf". Interview owner cookies are path="/", so the browser presents
// every interview it owns; we check whether any OTHER owned interview in the
// same shelf already consumed a seat (pending/paid shelf-pack Payment), verifying
// each owner cookie's signature to avoid false positives from forged cookies.
// Residual: clearing cookies / incognito yields a fresh identity — unavoidable
// without accounts (a deliberate product constraint); bounded by the pack's
// total seat count and per-IP rate limiting.
export async function participantAlreadyHasSeat(
  ownedCookies: OwnedInterviewCookie[],
  shelfId: string,
  currentInterviewId: string
): Promise<boolean> {
  const others = ownedCookies.filter((cookie) => cookie.interviewId !== currentInterviewId);
  if (others.length === 0) {
    return false;
  }

  // Bound the work: a real participant owns a handful of interviews.
  const candidateIds = others.slice(0, 30).map((cookie) => cookie.interviewId);
  const consumingInterviews = await prisma.interview.findMany({
    where: {
      id: { in: candidateIds },
      shelfId,
      payments: {
        some: { shelfPackId: { not: null }, status: { in: ["pending", "paid"] } },
      },
    },
    select: { id: true, ownerTokenSalt: true },
  });

  const valueByInterviewId = new Map(others.map((cookie) => [cookie.interviewId, cookie.value]));
  return consumingInterviews.some(
    (interview) =>
      interview.ownerTokenSalt != null &&
      verifyInterviewOwnerToken(
        interview.id,
        interview.ownerTokenSalt,
        valueByInterviewId.get(interview.id) ?? ""
      )
  );
}

/**
 * The prepaid seat this participant could really redeem for this interview,
 * or null. Mirrors the refusals in POST /api/shelf-packs/redeem that do not
 * pass with time: an open seat on the shelf, no seat already spent or held by
 * this interview, and none by another interview of this browser on the shelf.
 *
 * Today's AI budget is deliberately left out: it is back tomorrow, while a
 * free book made in the meantime would put the seat out of reach for good.
 */
export async function findRedeemableShelfPackSeat(params: {
  shelfId: string;
  interviewId: string;
  cookieHeader: string | null;
}): Promise<ShelfPackSeatAvailability | null> {
  const { shelfId, interviewId, cookieHeader } = params;
  const seat = await getAvailableShelfPackSeat(shelfId);
  if (!seat) return null;

  const seatPayment = await prisma.payment.findFirst({
    where: { interviewId, shelfPackId: { not: null }, status: { in: ["pending", "paid"] } },
    select: { id: true },
  });
  if (seatPayment) return null;

  const ownedCookies = parseOwnedInterviewCookieHeader(cookieHeader);
  if (await participantAlreadyHasSeat(ownedCookies, shelfId, interviewId)) return null;

  return seat;
}
