import { prisma } from "./prisma";
import { getStripe } from "./stripe";
import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from "./i18n";
import { isValidPaymentType } from "./validation";
import {
  GENERATING_BOOK_TITLE,
  processPaymentAndGenerateBook,
} from "./processPayment";
import {
  LIVENESS_BOOK_SELECT,
  claimGenerationRequeue,
  decideStalledAction,
  type StalledAction,
} from "./generationLiveness";
import { failStalledGeneration } from "./staleGeneration";

/**
 * The generation locale is not stored on Payment/Book. Recover it from the
 * signed Stripe session metadata (real checkouts), else from the untouched
 * English placeholder title, else fall back to ja.
 */
export async function readPurchaseLocale(
  stripeSessionId: string,
  bookTitle?: string | null
): Promise<SupportedLocale> {
  // Until the first queue delivery replaces it, the placeholder title reveals
  // the locale the book was bought in.
  if (bookTitle === GENERATING_BOOK_TITLE.en) return "en";
  if (!stripeSessionId.startsWith("cs_")) return DEFAULT_LOCALE;
  try {
    const session = await getStripe().checkout.sessions.retrieve(stripeSessionId);
    const value = session.metadata?.locale;
    return value != null && isSupportedLocale(value) ? value : DEFAULT_LOCALE;
  } catch (error) {
    console.error("[GENERATION_RECOVERY] Could not read purchase locale", error);
    return DEFAULT_LOCALE;
  }
}

export type RecoveryOutcome = "none" | "requeued" | "failed";

/**
 * Single entry point for stalled-generation handling, shared by the owner's
 * status poll, the checkout verify poll and the 10-minute watchdog cron:
 *   - queue busy or book recently active → nothing
 *   - chain lost → re-enqueue once (atomic claim first, then Stripe/DB work)
 *   - re-enqueue produced no progress → fail + refund
 *
 * Callers are responsible for authorization (owner cookie / CRON_SECRET).
 */
export async function recoverStalledGeneration(
  bookId: string,
  now: number = Date.now()
): Promise<RecoveryOutcome> {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: { ...LIVENESS_BOOK_SELECT, title: true },
  });
  if (!book) return "none";

  const action: StalledAction = await decideStalledAction(book, now);
  if (action === "fail") {
    return (await failStalledGeneration(book)) ? "failed" : "none";
  }
  if (action !== "requeue") return "none";

  const payment = await prisma.payment.findUnique({ where: { bookId } });
  if (!payment || payment.status !== "paid") return "none";

  // Claim before any Stripe call so concurrent polls cost one DB write each.
  if (!(await claimGenerationRequeue(book))) return "none";

  await processPaymentAndGenerateBook({
    paymentId: payment.id,
    stripePaymentIntentId: payment.stripePaymentIntent,
    interviewId: payment.interviewId,
    illustrationStyle: payment.illustrationStyle,
    plan: payment.plan,
    pageCount: payment.pageCount,
    type: isValidPaymentType(payment.type) ? payment.type : "initial",
    sourceBookId: payment.sourceBookId,
    locale: await readPurchaseLocale(payment.stripeSessionId, book.title),
    requeueExisting: true,
  });
  return "requeued";
}
