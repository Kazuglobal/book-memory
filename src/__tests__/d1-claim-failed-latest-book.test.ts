import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteD1, type SqliteD1 } from "@/test-utils/sqliteD1";

// Adversarial review (2026-10-27): a failed first book keeps isLatest=1, and
// the partial unique index allows one isLatest book per interview. Buying the
// book again from the failure screen therefore could never create the new
// Book — the buyer was charged, the claim kept failing, and the Payment stayed
// `pending` with nothing to refund it. These run the real D1 statements
// against the real schema (migrations/*.sql).

const mocks = vi.hoisted(() => ({ getD1: vi.fn() }));
vi.mock("@/lib/cloudflare", () => ({ getD1: mocks.getD1 }));

const NOW = "2026-10-27T00:00:00.000Z";
let d1: SqliteD1;

function seed(bookStatus: "failed" | "completed" | "generating") {
  const run = (sql: string, ...values: Array<string | number | null>) =>
    d1.sqlite.prepare(sql).run(...values);
  run(`INSERT INTO "Interview" ("id", "status", "updatedAt") VALUES ('iv1', 'completed', ?)`, NOW);
  run(
    `INSERT INTO "Book" ("id", "interviewId", "title", "isLatest", "status", "updatedAt")
     VALUES ('bookA', 'iv1', 'A', 1, ?, ?)`,
    bookStatus,
    NOW
  );
  run(
    `INSERT INTO "Payment" ("id", "interviewId", "email", "type", "illustrationStyle", "plan",
       "pageCount", "amountYen", "stripeSessionId", "status", "bookId", "updatedAt")
     VALUES ('p1', 'iv1', 'a@example.com', 'initial', 'watercolor', 'light', 4, 980, 'cs_1', ?, 'bookA', ?)`,
    bookStatus === "failed" ? "refunded" : "paid",
    NOW
  );
  run(
    `INSERT INTO "Payment" ("id", "interviewId", "email", "type", "illustrationStyle", "plan",
       "pageCount", "amountYen", "stripeSessionId", "status", "updatedAt")
     VALUES ('p2', 'iv1', 'a@example.com', 'initial', 'storybook', 'light', 4, 980, 'cs_2', 'pending', ?)`,
    NOW
  );
}

const claimInput = {
  paymentId: "p2",
  stripePaymentIntentId: "pi_2",
  interviewId: "iv1",
  title: "生成中の絵本",
  authorName: null,
  ownerTokenSalt: "salt",
  isLatest: true,
  illustrationStyle: "storybook",
};

const book = (id: string) =>
  d1.sqlite.prepare(`SELECT "isLatest", "status" FROM "Book" WHERE "id" = ?`).get(id) as
    | { isLatest: number; status: string }
    | undefined;
const payment = (id: string) =>
  d1.sqlite.prepare(`SELECT "status", "bookId" FROM "Payment" WHERE "id" = ?`).get(id) as {
    status: string;
    bookId: string | null;
  };

describe("claimPaymentAndCreateBookD1 with an earlier book on the interview", () => {
  beforeEach(() => {
    vi.resetModules();
    d1 = createSqliteD1();
    mocks.getD1.mockReturnValue(d1.db);
  });

  it("replaces a failed latest book: the new book becomes the latest and the payment is linked", async () => {
    seed("failed");
    const { claimPaymentAndCreateBookD1 } = await import("@/lib/d1Atomic");

    const result = await claimPaymentAndCreateBookD1(claimInput);

    expect(result.claimed).toBe(true);
    expect(book("bookA")).toEqual({ isLatest: 0, status: "failed" });
    expect(book(result.bookId)).toEqual({ isLatest: 1, status: "generating" });
    expect(payment("p2")).toEqual({ status: "paid", bookId: result.bookId });
  });

  it.each(["completed", "generating"] as const)(
    "never demotes a %s latest book: the claim fails as a conflict and nothing changes",
    async (status) => {
      seed(status);
      const { claimPaymentAndCreateBookD1, LatestBookConflictError } = await import("@/lib/d1Atomic");

      await expect(claimPaymentAndCreateBookD1(claimInput)).rejects.toBeInstanceOf(
        LatestBookConflictError
      );
      expect(book("bookA")).toEqual({ isLatest: 1, status });
      expect(payment("p2")).toEqual({ status: "pending", bookId: null });
    }
  );

  it("a regeneration claim (isLatest=false) leaves a failed latest book alone", async () => {
    seed("failed");
    const { claimPaymentAndCreateBookD1 } = await import("@/lib/d1Atomic");

    const result = await claimPaymentAndCreateBookD1({ ...claimInput, isLatest: false });

    expect(result.claimed).toBe(true);
    expect(book("bookA")).toEqual({ isLatest: 1, status: "failed" });
    expect(book(result.bookId)?.isLatest).toBe(0);
  });
});
