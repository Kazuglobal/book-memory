import type Stripe from "stripe";
import { checkoutTotalMatches, checkoutUsesInclusivePrice } from "./checkout";
import { FREE_PLAN_KEY } from "./constants";
import { DEFAULT_LOCALE, type SupportedLocale } from "./i18n";
import { prisma } from "./prisma";

// An abandoned Stripe Checkout (the buyer pressed "back" on Stripe) leaves its
// Payment row `pending`. The partial unique indexes allow one pending initial
// payment per interview and one pending regenerate per source book, and
// nothing ever moved such a row out of `pending`, so every later attempt —
// another checkout or a prepaid pack seat — was refused as "already in
// progress" forever. Before starting a new checkout we therefore ask Stripe
// what really happened to the blocking session.
//
// Safety rule: a new Stripe session may only be created after Stripe itself
// reports the old one as expired (or we expired it). Whenever the state cannot
// be determined, the caller keeps refusing ("busy") instead of risking a
// second charge.

/** The Payment fields this decision reads. */
export interface BlockingPayment {
  id: string;
  status: string;
  bookId: string | null;
  stripeSessionId: string;
  shelfPackId: string | null;
  ownerClaimToken: string | null;
  email: string;
  type: string;
  illustrationStyle: string;
  plan: string;
  pageCount: number;
  amountYen: number;
  sourceBookId: string | null;
  createdAt?: Date;
}

/** What the buyer is asking for now. `email` must already be normalized. */
export interface RequestedCheckout {
  email: string;
  type: string;
  illustrationStyle: string;
  plan: string;
  pageCount: number;
  amountYen: number;
  sourceBookId: string | null;
  /** The book is generated in the language stored on the Stripe session. */
  locale: SupportedLocale;
}

export type BlockingPaymentResolution =
  /** No usable blocker remains: create a new session. */
  | { kind: "proceed" }
  /** The same purchase is still open on Stripe: send the buyer back to it. */
  | { kind: "resume"; checkoutUrl: string; sessionId: string; paymentId: string }
  /** Stripe took the money; let /checkout/success finish the order. */
  | { kind: "verify"; sessionId: string }
  /** The order is complete and its book exists. */
  | { kind: "bookReady"; bookId: string }
  /** A prepaid pack seat was already spent on this interview (its book deleted). */
  | { kind: "seatUsed" }
  /** Cannot decide safely: keep refusing. */
  | { kind: "busy" };

// Resuming a session that is about to expire would strand the buyer on
// Stripe's "expired" page; replace it instead.
const RESUME_MIN_REMAINING_MS = 5 * 60 * 1000;

// A free book's Payment goes from `pending` to `paid` within the request that
// created it. One still pending after this long was left behind by a Worker
// that stopped in between, and nothing else would ever move it.
const FREE_PENDING_STALE_MS = 5 * 60 * 1000;

function isAbandonedFreePayment(payment: BlockingPayment, now: number): boolean {
  return (
    payment.status === "pending" &&
    payment.plan === FREE_PLAN_KEY &&
    !payment.bookId &&
    payment.createdAt !== undefined &&
    now - payment.createdAt.getTime() > FREE_PENDING_STALE_MS
  );
}

/** The two calls this module makes on `stripe.checkout.sessions`. */
interface CheckoutSessions {
  retrieve(id: string, params?: { expand: string[] }): Promise<Stripe.Checkout.Session>;
  expire(id: string): Promise<Stripe.Checkout.Session>;
}

function isSamePurchase(
  payment: BlockingPayment,
  session: Stripe.Checkout.Session,
  requested: RequestedCheckout
): boolean {
  // The Payment row has no locale; webhook/verify read it from the session
  // metadata (absent = DEFAULT_LOCALE). Resuming across a language switch
  // would generate the book in the previous language.
  const sessionLocale = session.metadata?.locale ?? DEFAULT_LOCALE;
  return (
    payment.email === requested.email &&
    payment.type === requested.type &&
    payment.illustrationStyle === requested.illustrationStyle &&
    payment.plan === requested.plan &&
    payment.pageCount === requested.pageCount &&
    payment.amountYen === requested.amountYen &&
    checkoutTotalMatches(session, requested.amountYen) &&
    (!session.automatic_tax?.enabled || checkoutUsesInclusivePrice(session)) &&
    session.adaptive_pricing?.enabled !== true &&
    (payment.sourceBookId ?? null) === (requested.sourceBookId ?? null) &&
    sessionLocale === requested.locale
  );
}

/**
 * A paid order. A claim links its Book in the same transaction, so a paid row
 * without one means the owner deleted the book (Payment.bookId is ON DELETE
 * SET NULL). That purchase is spent: it never blocks buying again by card —
 * but a prepaid pack seat is not handed out twice (`requested: null` is the
 * seat redemption).
 */
function resolvePaidPayment(
  payment: Pick<BlockingPayment, "bookId" | "shelfPackId">,
  requested: RequestedCheckout | null
): BlockingPaymentResolution {
  if (payment.bookId) return { kind: "bookReady", bookId: payment.bookId };
  return requested === null && payment.shelfPackId ? { kind: "seatUsed" } : { kind: "proceed" };
}

function resolveCompletedSession(
  session: Stripe.Checkout.Session,
  payment: BlockingPayment
): BlockingPaymentResolution {
  if (session.payment_status === "paid" || session.payment_status === "no_payment_required") {
    return { kind: "verify", sessionId: payment.stripeSessionId };
  }
  // Completed but not yet paid: an asynchronous payment method is still in
  // flight. A new session now could charge the buyer twice.
  console.error(
    `[ALERT][checkout_complete_unpaid] Payment ${payment.id} has a completed but unpaid ` +
      `Stripe session (${session.payment_status}); refusing a new checkout.`
  );
  return { kind: "busy" };
}

/**
 * Moves an abandoned pending Payment to `failed` so the partial unique index
 * no longer blocks a new attempt. The update is conditional on `pending`; when
 * it loses a race, the row is re-read and decided again.
 */
async function failAbandonedPayment(payment: BlockingPayment): Promise<BlockingPaymentResolution> {
  const claimed = await prisma.payment.updateMany({
    where: { id: payment.id, status: "pending" },
    data: { status: "failed" },
  });
  if (claimed.count === 1) {
    return { kind: "proceed" };
  }

  const latest = await prisma.payment.findUnique({
    where: { id: payment.id },
    select: { status: true, bookId: true },
  });
  if (latest?.status === "paid") {
    // The row changed under us a moment ago. A claim links its book at once;
    // anything else paid is left to the success page — a race never starts a
    // second checkout (unlike resolvePaidPayment's deleted-book case).
    return latest.bookId
      ? { kind: "bookReady", bookId: latest.bookId }
      : { kind: "verify", sessionId: payment.stripeSessionId };
  }
  // Already failed by the expired-session webhook: nothing blocks any more.
  return latest?.status === "failed" ? { kind: "proceed" } : { kind: "busy" };
}

/**
 * Decides what to do with the Payment that currently blocks a new checkout
 * for the same interview (initial) or source book (regenerate).
 * `requested: null` never resumes — used when the buyer switches to a prepaid
 * pack seat, so an open Stripe session is expired instead of reused.
 */
export async function resolveBlockingPayment(input: {
  payment: BlockingPayment;
  requested: RequestedCheckout | null;
  sessions: CheckoutSessions;
  now?: number;
}): Promise<BlockingPaymentResolution> {
  const { payment, requested, sessions } = input;
  const now = input.now ?? Date.now();

  if (payment.status === "paid") {
    return resolvePaidPayment(payment, requested);
  }
  if (isAbandonedFreePayment(payment, now)) {
    return failAbandonedPayment(payment);
  }
  // A pack seat or free 2-page book's ¥0 payment has no Stripe session: never touch it here.
  if (
    payment.status !== "pending" ||
    payment.shelfPackId ||
    payment.plan === FREE_PLAN_KEY ||
    payment.stripeSessionId.startsWith("free_")
  ) {
    return { kind: "busy" };
  }

  let session: Stripe.Checkout.Session;
  try {
    session = requested
      ? await sessions.retrieve(payment.stripeSessionId, { expand: ["line_items"] })
      : await sessions.retrieve(payment.stripeSessionId);
  } catch (error) {
    console.error(`[pendingCheckout] could not read Stripe session for payment ${payment.id}:`, error);
    return { kind: "busy" };
  }

  if (session.status === "complete") {
    return resolveCompletedSession(session, payment);
  }

  if (session.status === "open") {
    const remainingMs = session.expires_at * 1000 - now;
    if (
      requested &&
      session.url &&
      payment.ownerClaimToken &&
      remainingMs > RESUME_MIN_REMAINING_MS &&
      isSamePurchase(payment, session, requested)
    ) {
      return {
        kind: "resume",
        checkoutUrl: session.url,
        sessionId: session.id,
        paymentId: payment.id,
      };
    }

    try {
      await sessions.expire(session.id);
    } catch (error) {
      // Stripe refuses to expire a session that just completed (the buyer
      // may have paid in another tab): read it again before deciding.
      const latest = await sessions.retrieve(session.id).catch(() => null);
      if (latest?.status === "complete") {
        return resolveCompletedSession(latest, payment);
      }
      if (latest?.status !== "expired") {
        console.error(`[pendingCheckout] could not expire Stripe session for payment ${payment.id}:`, error);
        return { kind: "busy" };
      }
    }
    return failAbandonedPayment(payment);
  }

  if (session.status === "expired") {
    return failAbandonedPayment(payment);
  }

  // The safety rule above, made explicit: only "expired" frees the slot.
  console.error(
    `[pendingCheckout] unexpected Stripe session status "${String(session.status)}" for payment ${payment.id}`
  );
  return { kind: "busy" };
}

/**
 * Read-only first look at a pending card checkout, for callers that must run
 * other checks before giving it up (seat redemption). When Stripe already
 * completed it, the answer (verify, or busy for an unpaid async method) needs
 * nothing else; null means it is still open or expired — or unreadable right
 * now — and the caller decides later: resolveBlockingPayment reads Stripe again
 * before it expires anything. Never expires anything.
 */
export async function peekCompletedCheckout(
  payment: BlockingPayment,
  sessions: CheckoutSessions
): Promise<BlockingPaymentResolution | null> {
  let session: Stripe.Checkout.Session;
  try {
    session = await sessions.retrieve(payment.stripeSessionId);
  } catch (error) {
    console.error(`[pendingCheckout] could not read Stripe session for payment ${payment.id}:`, error);
    return null;
  }
  return session.status === "complete" ? resolveCompletedSession(session, payment) : null;
}

/**
 * `checkout.session.expired` for a book purchase: the buyer abandoned it, so
 * the pending row must stop blocking the next attempt. Paid rows and pack
 * seats are never touched.
 */
export async function failExpiredCheckoutPayment(stripeSessionId: string): Promise<void> {
  await prisma.payment.updateMany({
    where: { stripeSessionId, status: "pending", shelfPackId: null },
    data: { status: "failed" },
  });
}
