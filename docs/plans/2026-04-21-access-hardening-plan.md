# Access Hardening Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Keep reunion friends able to read shared books while blocking interview/book access that currently works with a guessed direct URL.

**Architecture:** Introduce interview-owner cookies that mirror the existing book-owner pattern, then require those cookies on every interview page/API that reveals or mutates private state. For books, treat `/share/[uuid]` as the only public individual-book entrypoint and make direct `/book/[bookId]` and `/api/books/[bookId]` available only to owners; public shelves should link to the share URL, not the raw book ID route.

**Tech Stack:** Next.js App Router, Route Handlers, Prisma, Vitest, signed HTTP-only cookies

---

### Task 1: Add Interview Ownership Primitives

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_add_interview_owner_token_salt/migration.sql`
- Create: `src/lib/interviewOwnership.ts`
- Modify: `src/app/api/interviews/route.ts`
- Test: `src/__tests__/interview-route.test.ts`
- Create: `src/__tests__/interview-ownership.test.ts`

**Step 1: Write the failing schema-aware/unit tests**

```ts
it("sets an interview owner cookie when creating an interview", async () => {
  mocks.generateFirstQuestion.mockResolvedValue("最初の質問");
  mocks.interviewCreate.mockResolvedValue({
    id: "interview_1",
    ownerTokenSalt: "salt_123",
  });

  const { POST } = await import("@/app/api/interviews/route");
  const response = await POST(
    new Request("http://localhost/api/interviews", {
      method: "POST",
      body: JSON.stringify({}),
    })
  );

  expect(response.headers.get("set-cookie") ?? "").toContain("ehon_interview_owner_interview_1=");
});

it("accepts a matching interview owner cookie", async () => {
  const { createInterviewOwnerCookie, assertCanEditInterview } = await import("@/lib/interviewOwnership");
  const cookie = createInterviewOwnerCookie("interview_1", "salt_123");
  const request = new Request("http://localhost", {
    headers: { cookie: `${cookie.name}=${cookie.value}` },
  });

  await expect(assertCanEditInterview(request, "interview_1", "salt_123")).resolves.toBe(true);
});
```

**Step 2: Run tests to verify they fail**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/interview-route.test.ts src/__tests__/interview-ownership.test.ts`
Expected: FAIL because the interview route does not set cookies and `src/lib/interviewOwnership.ts` does not exist yet.

**Step 3: Add the minimal schema and cookie implementation**

```prisma
model Interview {
  id             String          @id @default(cuid())
  status         String          @default("active")
  shelfId        String?
  authorName     String?
  ownerTokenSalt String?
  createdAt      DateTime        @default(now())
  updatedAt      DateTime        @updatedAt
  turns          InterviewTurn[]
  shelf          Shelf?          @relation(fields: [shelfId], references: [id])
  books          Book[]
}
```

```ts
import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_PREFIX = "ehon_interview_owner_";

export function createInterviewOwnerCookie(interviewId: string, ownerTokenSalt: string) {
  const value = createHmac("sha256", getOwnershipSecret())
    .update(`${interviewId}:${ownerTokenSalt}`)
    .digest("hex");

  return {
    name: `${COOKIE_PREFIX}${interviewId}`,
    value,
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    },
  };
}

export async function assertCanEditInterview(
  request: Request,
  interviewId: string,
  ownerTokenSalt: string | null | undefined
) {
  if (!ownerTokenSalt) return false;
  const actual = parseCookieHeader(request.headers.get("cookie"), `${COOKIE_PREFIX}${interviewId}`);
  const expected = createInterviewOwnerCookie(interviewId, ownerTokenSalt).value;
  return actual != null && timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
}
```

```ts
const interview = await prisma.interview.create({
  data: {
    ...interviewData,
    ownerTokenSalt: crypto.randomUUID(),
  },
});

const ownerCookie = createInterviewOwnerCookie(interview.id, interview.ownerTokenSalt!);
const response = NextResponse.json({
  success: true,
  data: { interviewId: interview.id, firstQuestion },
});
response.cookies.set(ownerCookie.name, ownerCookie.value, ownerCookie.options);
return response;
```

**Step 4: Run tests to verify they pass**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/interview-route.test.ts src/__tests__/interview-ownership.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/interviewOwnership.ts src/app/api/interviews/route.ts src/__tests__/interview-route.test.ts src/__tests__/interview-ownership.test.ts
git commit -m "feat: sign interview ownership cookies"
```

### Task 2: Gate Interview Pages and APIs to the Interview Owner

**Files:**
- Modify: `src/app/api/interviews/[interviewId]/route.ts`
- Modify: `src/app/api/interviews/[interviewId]/turns/route.ts`
- Modify: `src/app/interview/[interviewId]/page.tsx`
- Modify: `src/app/style-select/[interviewId]/page.tsx`
- Modify: `src/app/plan-select/[interviewId]/page.tsx`
- Modify: `src/components/InterviewChat.tsx`
- Create: `src/__tests__/interview-access-route.test.ts`
- Create: `src/__tests__/interview-page-ownership.test.ts`

**Step 1: Write the failing access-control tests**

```ts
it("returns 403 from GET /api/interviews/[interviewId] without the owner cookie", async () => {
  mocks.interviewFindUnique.mockResolvedValue({
    id: "interview_1",
    ownerTokenSalt: "salt_123",
    turns: [],
  });
  mocks.assertCanEditInterview.mockResolvedValue(false);

  const { GET } = await import("@/app/api/interviews/[interviewId]/route");
  const response = await GET(new Request("http://localhost"), {
    params: { interviewId: "interview_1" },
  });

  expect(response.status).toBe(403);
});

it("calls notFound for a direct interview page without ownership", async () => {
  mocks.interviewFindUnique.mockResolvedValue({
    id: "interview_1",
    ownerTokenSalt: "salt_123",
    turns: [],
    status: "active",
  });
  mocks.canEditInterviewById.mockResolvedValue(false);

  const InterviewPage = (await import("@/app/interview/[interviewId]/page")).default;
  await InterviewPage({ params: { interviewId: "interview_1" } });

  expect(mocks.notFound).toHaveBeenCalled();
});
```

**Step 2: Run tests to verify they fail**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/interview-access-route.test.ts src/__tests__/interview-page-ownership.test.ts`
Expected: FAIL because direct interview routes/pages are still public.

**Step 3: Implement minimal gating**

```ts
const interview = await prisma.interview.findUnique({
  where: { id: params.interviewId },
  include: { turns: { orderBy: { turnIndex: "asc" } } },
});

if (!interview) {
  return NextResponse.json({ success: false, error: "インタビューが見つかりません" }, { status: 404 });
}

const canEdit = await assertCanEditInterview(request, interview.id, interview.ownerTokenSalt);
if (!canEdit) {
  return NextResponse.json(
    { success: false, error: "このインタビューを表示する権限がありません" },
    { status: 403 }
  );
}
```

```ts
const editable = await canEditInterviewById(params.interviewId);
if (!editable) notFound();
```

```ts
if (res.status === 403) {
  setError("このインタビューを開く権限がありません。作成した端末から開いてください。");
  setSending(false);
  return;
}
```

**Step 4: Run tests to verify they pass**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/interview-access-route.test.ts src/__tests__/interview-page-ownership.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/interviews/[interviewId]/route.ts src/app/api/interviews/[interviewId]/turns/route.ts src/app/interview/[interviewId]/page.tsx src/app/style-select/[interviewId]/page.tsx src/app/plan-select/[interviewId]/page.tsx src/components/InterviewChat.tsx src/__tests__/interview-access-route.test.ts src/__tests__/interview-page-ownership.test.ts
git commit -m "feat: require interview ownership for private flows"
```

### Task 3: Make `/share/[uuid]` the Only Public Individual-Book Entry

**Files:**
- Modify: `src/app/book/[bookId]/page.tsx`
- Modify: `src/app/api/books/[bookId]/route.ts`
- Modify: `src/components/ShelfBookGrid.tsx`
- Modify: `src/app/api/share/[uuid]/route.ts`
- Create: `src/lib/publicBookAccess.ts`
- Modify: `src/__tests__/book-page-ownership.test.ts`
- Modify: `src/__tests__/book-route.test.ts`
- Modify: `src/__tests__/shelf-api.test.ts`
- Create: `src/__tests__/shelf-book-grid.test.tsx`

**Step 1: Write the failing public-access tests**

```ts
it("returns 403 for direct /api/books/[bookId] access when the requester is not the owner", async () => {
  mocks.bookFindUnique.mockResolvedValue({
    id: "book_1",
    ownerTokenSalt: "salt_123",
    status: "completed",
    pages: [],
  });
  mocks.assertCanEditBook.mockResolvedValue(false);

  const { GET } = await import("@/app/api/books/[bookId]/route");
  const response = await GET(new Request("http://localhost"), {
    params: { bookId: "book_1" },
  });

  expect(response.status).toBe(403);
});

it("links shelf cards to /share/[uuid] when a public share exists", async () => {
  render(
    <ShelfBookGrid
      shelfName="同期会"
      books={[{ id: "book_1", title: "公開絵本", status: "completed", shareUuid: "share_1" }]}
    />
  );

  expect(screen.getByRole("link")).toHaveAttribute("href", "/share/share_1");
});
```

**Step 2: Run tests to verify they fail**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-page-ownership.test.ts src/__tests__/book-route.test.ts src/__tests__/shelf-api.test.ts src/__tests__/shelf-book-grid.test.tsx`
Expected: FAIL because direct book routes still work publicly and shelf cards still point to `/book/[bookId]`.

**Step 3: Implement minimal public-route enforcement**

```ts
export function resolvePublicBookHref(book: { id: string; shareUuid?: string | null }) {
  return book.shareUuid ? `/share/${book.shareUuid}` : null;
}
```

```ts
const editable = await canEditBookById(book.id);
if (!editable) {
  notFound();
}
```

```ts
const canEdit = await assertCanEditBook(request, params.bookId, book.ownerTokenSalt);
if (!canEdit) {
  return NextResponse.json(
    { success: false, error: "この絵本を表示する権限がありません。共有リンクから開いてください" },
    { status: 403 }
  );
}
```

```ts
const href = book.shareUuid ? `/share/${book.shareUuid}` : "#";
const isDisabled = !book.shareUuid;
```

Also extend the shelf/share queries so each `BookSummary` includes the current active `shareUuid`, and keep `/api/share/[uuid]` unchanged except for a regression test that confirms expiry/private checks stay intact.

**Step 4: Run tests to verify they pass**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-page-ownership.test.ts src/__tests__/book-route.test.ts src/__tests__/shelf-api.test.ts src/__tests__/shelf-book-grid.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/book/[bookId]/page.tsx src/app/api/books/[bookId]/route.ts src/components/ShelfBookGrid.tsx src/app/api/share/[uuid]/route.ts src/lib/publicBookAccess.ts src/__tests__/book-page-ownership.test.ts src/__tests__/book-route.test.ts src/__tests__/shelf-api.test.ts src/__tests__/shelf-book-grid.test.tsx
git commit -m "feat: restrict direct book access to owners"
```

### Task 4: Regression Verification and UX Cleanup

**Files:**
- Modify: `src/components/ShelfJoinForm.tsx`
- Modify: `src/components/PlanSelector.tsx`
- Modify: `src/types/index.ts`
- Modify: `src/__tests__/interview-route.test.ts`
- Modify: `src/__tests__/shelf-api.test.ts`
- Modify: `README.md`
- Modify: `.env.example`

**Step 1: Write the failing regression tests/documentation assertions**

```ts
it("returns a stable interviewId while relying on the owner cookie for follow-up pages", async () => {
  // Verify the response shape stays unchanged so the frontend does not break.
});

it("includes shareUuid in the public shelf payload so clients can build /share links", async () => {
  // Verify BookSummary contains the share UUID used by ShelfBookGrid.
});
```

**Step 2: Run tests to verify they fail**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/interview-route.test.ts src/__tests__/shelf-api.test.ts`
Expected: FAIL after the API contract changes to expose `shareUuid`.

**Step 3: Implement the minimal follow-up changes**

```ts
type BookSummary = {
  id: string;
  title: string;
  authorName?: string | null;
  status: "completed" | "partial";
  coverImagePath: string | null;
  shareUuid?: string | null;
};
```

```md
BOOK_OWNER_SECRET="replace-me"

# Interview editing remains cookie-based on the browser that created the interview.
# Shared reading remains available via /share/{uuid}.
```

Update the copy only where needed so the UX explains that:
- interview continuation must happen on the creator's browser
- friends should use the generated share URL for reading

**Step 4: Run focused tests and typecheck**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/interview-route.test.ts src/__tests__/shelf-api.test.ts`
Expected: PASS

Run: `node .\node_modules\typescript\bin\tsc --noEmit`
Expected: PASS

If disk space has been cleared first:

Run: `node .\node_modules\vitest\vitest.mjs run`
Expected: PASS

**Step 5: Commit**

```bash
git add src/components/ShelfJoinForm.tsx src/components/PlanSelector.tsx src/types/index.ts src/__tests__/interview-route.test.ts src/__tests__/shelf-api.test.ts README.md .env.example
git commit -m "docs: clarify owner-only interview and shared reading flow"
```

### Release Checklist

**Files:**
- Inspect: `src/app/api/interviews/[interviewId]/route.ts`
- Inspect: `src/app/api/interviews/[interviewId]/turns/route.ts`
- Inspect: `src/app/book/[bookId]/page.tsx`
- Inspect: `src/app/api/books/[bookId]/route.ts`
- Inspect: `src/app/api/share/[uuid]/route.ts`

**Step 1: Verify private interview access**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/interview-route.test.ts src/__tests__/interview-access-route.test.ts src/__tests__/interview-page-ownership.test.ts`
Expected: PASS

**Step 2: Verify shared reading still works**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-route.test.ts src/__tests__/book-page-ownership.test.ts src/__tests__/shelf-api.test.ts src/__tests__/shelf-book-grid.test.tsx`
Expected: PASS

**Step 3: Verify no type regressions**

Run: `node .\node_modules\typescript\bin\tsc --noEmit`
Expected: PASS

**Step 4: Verify full suite when disk pressure is resolved**

Run: `node .\node_modules\vitest\vitest.mjs run`
Expected: PASS

**Step 5: Prepare release note**

```md
- Interivew URLs are now owner-only on the browser that created them.
- Friends and reunion participants must use the generated `/share/{uuid}` URL to read a book.
- Direct `/book/{bookId}` access is no longer a public sharing mechanism.
```
