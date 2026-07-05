import { notFound } from "next/navigation";
import type { Metadata } from "next";
import ShelfBookGrid from "@/components/ShelfBookGrid";
import ShelfDeleteButton from "@/components/ShelfDeleteButton";
import ShelfJoinCta from "@/components/ShelfJoinCta";
import ShelfManagePanel from "@/components/ShelfManagePanel";
import ShelfPackPanel from "@/components/ShelfPackPanel";
import ShelfReminderCard from "@/components/ShelfReminderCard";
import { resolveImagePath } from "@/lib/bookResponse";
import { prisma } from "@/lib/prisma";
import { isShelfOwner } from "@/lib/shelfOwnership";
import { getEventCountdown, selectInProgressAuthorNames } from "@/lib/shelfView";
import { isValidUuid } from "@/lib/validation";
import type { BookSummary } from "@/types";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

const EVENT_DATE_FORMATTER = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "long",
  timeZone: "UTC",
});

function CountdownBadge({ eventDate, now }: { eventDate: Date; now: Date }) {
  const countdown = getEventCountdown(eventDate, now);

  if (countdown.kind === "past") {
    return null;
  }

  return (
    <p className="inline-flex items-center gap-2 rounded-full bg-coral/10 px-4 py-2 text-sm font-bold text-coral">
      {countdown.kind === "today"
        ? "いよいよ今日が同窓会です"
        : `同窓会まであと${countdown.daysLeft}日`}
    </p>
  );
}

function ParticipationProgress({
  participantCount,
  completedCount,
}: {
  participantCount: number;
  completedCount: number;
}) {
  if (participantCount === 0) {
    return null;
  }

  const percent = Math.min(
    100,
    Math.round((completedCount / participantCount) * 100)
  );

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-bold text-charcoal">
        {participantCount}人が参加 ・ {completedCount}冊完成
      </p>
      <div
        className="h-2 w-full max-w-sm overflow-hidden rounded-full bg-charcoal/10"
        role="progressbar"
        aria-valuenow={completedCount}
        aria-valuemin={0}
        aria-valuemax={participantCount}
        aria-label="絵本の完成状況"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-mint to-sky"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

export default async function ShelfPage({
  params,
}: {
  params: Promise<{ shareUuid: string }>;
}) {
  const now = new Date();
  const { shareUuid } = await params;

  if (!isValidUuid(shareUuid)) {
    notFound();
  }

  const shelf = await prisma.shelf.findUnique({
    where: { shareUuid },
    select: {
      id: true,
      name: true,
      eventDate: true,
      answerDeadline: true,
      description: true,
      joinToken: true,
      shareUuid: true,
      ownerTokenSalt: true,
      interviews: {
        where: { authorName: { not: null } },
        select: {
          authorName: true,
          status: true,
          books: {
            where: { isLatest: true },
            select: { id: true, status: true },
            take: 1,
          },
        },
      },
      books: {
        where: {
          book: {
            isLatest: true,
            status: { in: ["completed", "partial"] },
            shareLinks: {
              some: {
                isPublic: true,
                expiresAt: { gt: now },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
        include: {
          book: {
            include: {
              pages: {
                where: { pageIndex: 0 },
                select: { imagePath: true, imageStorageKey: true },
              },
              shareLinks: {
                where: {
                  isPublic: true,
                  expiresAt: { gt: now },
                },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { uuid: true },
              },
              _count: {
                select: {
                  likes: true,
                  comments: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!shelf) {
    notFound();
  }

  const books = shelf.books.map(({ book }) => ({
    id: book.id,
    title: book.title,
    authorName: book.authorName,
    isLatest: book.isLatest,
    illustrationStyle: book.illustrationStyle,
    status: book.status as BookSummary["status"],
    createdAt: book.createdAt.toISOString(),
    coverImagePath: book.pages[0] ? resolveImagePath(book.pages[0]) : null,
    likeCount: book._count?.likes ?? 0,
    commentCount: book._count?.comments ?? 0,
    publicShareUuid: book.shareLinks[0]?.uuid ?? null,
  }));

  const visibleBookIds = books.map((book) => book.id);
  const participants = shelf.interviews.map((interview) => ({
    authorName: interview.authorName,
    interviewStatus: interview.status,
    latestBookId: interview.books[0]?.id ?? null,
    latestBookStatus: interview.books[0]?.status ?? null,
  }));
  const inProgressAuthors = selectInProgressAuthorNames(
    participants,
    visibleBookIds
  );
  const participantCount = participants.filter(
    (participant) => (participant.authorName?.trim().length ?? 0) > 0
  ).length;

  const joinHref = `/join/${shelf.joinToken}?from=shelf`;
  const canManage = await isShelfOwner(shelf.id, shelf.ownerTokenSalt);

  const packs = canManage
    ? await prisma.shelfPack.findMany({
        where: { shelfId: shelf.id },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          plan: true,
          seatsTotal: true,
          seatsUsed: true,
          status: true,
        },
      })
    : [];

  return (
    <div className="flex flex-col gap-8 py-4">
      <section className="rounded-3xl border border-lavender/15 bg-white p-6 shadow-book sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-3">
            <p className="text-xs font-bold text-accent-deep tracking-wide">みんなの絵本棚</p>
            <h1 className="app-display text-3xl text-ink">{shelf.name}</h1>
            {(shelf.eventDate || shelf.answerDeadline) && (
              <div className="flex flex-wrap items-center gap-3">
                {shelf.eventDate && (
                  <p className="text-sm font-bold text-charcoal">
                    開催日: {EVENT_DATE_FORMATTER.format(shelf.eventDate)}
                  </p>
                )}
                {shelf.answerDeadline && (
                  <p className="text-sm font-bold text-charcoal">
                    回答締切: {EVENT_DATE_FORMATTER.format(shelf.answerDeadline)}
                  </p>
                )}
                {shelf.eventDate && (
                  <CountdownBadge eventDate={shelf.eventDate} now={now} />
                )}
              </div>
            )}
            {shelf.description && (
              <p className="max-w-2xl whitespace-pre-line rounded-2xl bg-sunshine/10 px-4 py-3 text-sm leading-relaxed text-charcoal">
                {shelf.description}
              </p>
            )}
            <ParticipationProgress
              participantCount={participantCount}
              completedCount={books.length}
            />
            <p className="text-base text-charcoal-light max-w-2xl">
              完成した最新版の絵本だけを一覧表示しています。カードを開くとそのまま読めます。
            </p>
          </div>
          <ShelfJoinCta
            href={joinHref}
            className="btn-primary w-full sm:w-auto"
            shareUuid={shelf.shareUuid}
            location="shelf_header"
          >
            この本棚に自分の絵本を追加する
          </ShelfJoinCta>
        </div>
      </section>

      {canManage && (
        <section className="rounded-3xl border border-lavender/15 bg-white p-6 shadow-book sm:p-8">
          <ShelfManagePanel
            shelfId={shelf.id}
            initialName={shelf.name}
            initialEventDate={
              shelf.eventDate
                ? shelf.eventDate.toISOString().slice(0, 10)
                : null
            }
            initialAnswerDeadline={
              shelf.answerDeadline
                ? shelf.answerDeadline.toISOString().slice(0, 10)
                : null
            }
            initialDescription={shelf.description}
            initialJoinToken={shelf.joinToken}
          />
          <div className="mt-6 border-t border-charcoal/10 pt-6">
            <ShelfPackPanel shelfId={shelf.id} packs={packs} />
          </div>
          <div className="mt-6 border-t border-charcoal/10 pt-6">
            <ShelfReminderCard
              shelfName={shelf.name}
              eventDate={shelf.eventDate ? shelf.eventDate.toISOString() : null}
              answerDeadline={
                shelf.answerDeadline ? shelf.answerDeadline.toISOString() : null
              }
              participantCount={participantCount}
              completedCount={books.length}
              joinToken={shelf.joinToken}
            />
          </div>
          <div className="mt-6 border-t border-charcoal/10 pt-6">
            <ShelfDeleteButton shelfId={shelf.id} />
          </div>
        </section>
      )}

      <ShelfBookGrid
        shelfName={shelf.name}
        books={books}
        joinHref={joinHref}
        shareUuid={shelf.shareUuid}
        inProgressAuthors={inProgressAuthors}
        isOwner={canManage}
        shelfId={shelf.id}
      />

      <section className="rounded-3xl border border-line bg-gradient-to-b from-paper-card to-paper-deep p-6 py-9 text-center shadow-book">
        <h2 className="app-display text-2xl text-ink">あなたの思い出も、本棚に並べませんか</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-charcoal-light">
          名前を入力してインタビューを始めると、完成した絵本がこの本棚に追加されます。
        </p>
        <ShelfJoinCta
          href={joinHref}
          className="btn-primary mt-5 w-full sm:w-auto"
          shareUuid={shelf.shareUuid}
          location="shelf_footer"
        >
          絵本を作って参加する
        </ShelfJoinCta>
      </section>
    </div>
  );
}
