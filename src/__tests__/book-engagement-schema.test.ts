import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("book engagement schema", () => {
  it("keeps likes unique per book and deletes engagement with the book", () => {
    const schema = fs.readFileSync(
      path.join(process.cwd(), "prisma", "schema.prisma"),
      "utf8"
    );

    expect(schema).toContain("model BookLike");
    expect(schema).toContain("@@unique([bookId, visitorIdHash])");
    expect(schema).toContain("model BookComment");
    expect(schema).toContain("@@index([bookId, createdAt])");
    expect(schema).toContain(
      "book          Book     @relation(fields: [bookId], references: [id], onDelete: Cascade)"
    );
    expect(schema).toContain(
      "book        Book     @relation(fields: [bookId], references: [id], onDelete: Cascade)"
    );
  });
});
