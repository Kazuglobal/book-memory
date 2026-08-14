import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getD1: vi.fn() }));

vi.mock("@/lib/cloudflare", () => ({ getD1: mocks.getD1 }));

class FakeStatement {
  bindings: unknown[] = [];
  first = vi.fn();

  constructor(readonly sql: string) {}

  bind(...values: unknown[]) {
    this.bindings = values;
    return this;
  }
}

function createFakeD1() {
  const statements: FakeStatement[] = [];
  const db = {
    prepare: vi.fn((sql: string) => {
      const statement = new FakeStatement(sql);
      statements.push(statement);
      return statement;
    }),
    batch: vi.fn(async () => []),
  };
  return { db, statements };
}

describe("claimPaymentAndCreateBookD1", () => {
  beforeEach(() => vi.clearAllMocks());

  it("claims Payment, inserts Book, links bookId, and asserts the invariant in one batch", async () => {
    const { db, statements } = createFakeD1();
    mocks.getD1.mockReturnValue(db);
    const { claimPaymentAndCreateBookD1 } = await import("@/lib/d1Atomic");

    const result = await claimPaymentAndCreateBookD1({
      paymentId: "payment_1",
      stripePaymentIntentId: "pi_1",
      interviewId: "interview_1",
      title: "生成中の絵本",
      authorName: "家族",
      ownerTokenSalt: "owner-salt",
      isLatest: true,
      illustrationStyle: "watercolor",
    });

    expect(result.claimed).toBe(true);
    expect(result.bookId).toMatch(/^c[a-f0-9]{24}$/);
    expect(db.batch).toHaveBeenCalledTimes(1);
    const sql = statements.map((statement) => statement.sql).join("\n");
    expect(sql).toContain('INSERT INTO "Book"');
    expect(sql).toContain('UPDATE "Payment" SET "status" = \'paid\'');
    expect(sql).toContain('"bookId" = ?');
    expect(sql).toContain('INSERT INTO "AtomicGuard"');
  });

  it("returns the winner bookId when a concurrent caller already committed", async () => {
    const { db, statements } = createFakeD1();
    db.batch.mockRejectedValue(new Error("guard failed"));
    db.prepare.mockImplementation((sql: string) => {
      const statement = new FakeStatement(sql);
      if (sql.includes('SELECT "bookId"')) {
        statement.first.mockResolvedValue({ bookId: "book_winner", status: "paid" });
      }
      statements.push(statement);
      return statement;
    });
    mocks.getD1.mockReturnValue(db);
    const { claimPaymentAndCreateBookD1 } = await import("@/lib/d1Atomic");

    await expect(
      claimPaymentAndCreateBookD1({
        paymentId: "payment_1",
        stripePaymentIntentId: "pi_1",
        interviewId: "interview_1",
        title: "生成中の絵本",
        authorName: null,
        ownerTokenSalt: "owner-salt",
        isLatest: true,
        illustrationStyle: "watercolor",
      })
    ).resolves.toEqual({ claimed: false, bookId: "book_winner" });
  });
});
