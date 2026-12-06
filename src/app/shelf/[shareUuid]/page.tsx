import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import ShelfArchive from "@/components/shelfArchive/ShelfArchive";
import ShelfBookGrid from "@/components/ShelfBookGrid";
import ShelfDeleteButton from "@/components/ShelfDeleteButton";
import ShelfJoinCta from "@/components/ShelfJoinCta";
import ShelfManagePanel from "@/components/ShelfManagePanel";
import ShelfPackPanel from "@/components/ShelfPackPanel";
import ShelfReminderCard from "@/components/ShelfReminderCard";
import { resolveCoverImagePath } from "@/lib/bookResponse";
import { prisma } from "@/lib/prisma";
import { deserializeShelfGroups, requestedShelfGroup } from "@/lib/shelfGroups";
import { isShelfOwner } from "@/lib/shelfOwnership";
import {
  countShelfParticipants,
  getEventCountdown,
  selectInProgressAuthorNames,
  shelfDisplayedBookWhere,
  toShelfParticipant,
} from "@/lib/shelfView";
import { isValidUuid } from "@/lib/validation";
import type { BookSummary } from "@/types";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

function CountdownBadge({ label }: { label: string }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full bg-coral/10 px-4 py-2 text-sm font-bold text-accent-deep">
      {label}
    </p>
  );
}

function ParticipationProgress({
  participantCount,
  completedCount,
  summary,
  progressLabel,
}: {
  participantCount: number;
  completedCount: number;
  summary: string;
  progressLabel: string;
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
      <p className="text-sm font-bold text-charcoal">{summary}</p>
      <div
        className="h-2 w-full max-w-sm overflow-hidden rounded-full bg-charcoal/10"
        role="progressbar"
        aria-valuenow={completedCount}
        aria-valuemin={0}
        aria-valuemax={participantCount}
        aria-label={progressLabel}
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
  searchParams,
}: {
  params: Promise<{ shareUuid: string }>;
  searchParams?: Promise<{ group?: string | string[] }>;
}) {
  const now = new Date();
  const { shareUuid } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const t = await getTranslations("shelfView");
  const format = await getFormatter();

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
      groupsJson: true,
      joinToken: true,
      shareUuid: true,
      ownerTokenSalt: true,
      interviews: {
        where: { authorName: { not: null } },
        select: {
          authorName: true,
          status: true,
          updatedAt: true,
          books: {
            where: { isLatest: true },
            select: { id: true, status: true },
            take: 1,
          },
          // The newest answer is the participant's last activity (UX-09).
          turns: {
            select: { createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
      books: {
        where: { book: shelfDisplayedBookWhere(now) },
        orderBy: { createdAt: "asc" },
        include: {
          book: {
            include: {
              // 表紙は Book.coverStorageKey が本命。まだ専用表紙を
              // 持っていない絵本のために1ページ目もあわせて引く。
              pages: {
                where: { pageIndex: 0 },
                select: { imagePath: true, imageStorageKey: true },
              },
              interview: {
                select: { groupName: true },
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

  const shelfGroups = deserializeShelfGroups(shelf.groupsJson);
  const requestedGroup = requestedShelfGroup(resolvedSearchParams?.group);
  const initialGroup = requestedGroup && shelfGroups.includes(requestedGroup) ? requestedGroup : null;

  const books = shelf.books.map(({ book }) => ({
    id: book.id,
    title: book.title,
    authorName: book.authorName,
    groupName: book.interview?.groupName ?? null,
    isLatest: book.isLatest,
    illustrationStyle: book.illustrationStyle,
    status: book.status as BookSummary["status"],
    createdAt: book.createdAt.toISOString(),
    coverImagePath: resolveCoverImagePath(book, book.pages[0] ?? null),
    likeCount: book._count?.likes ?? 0,
    commentCount: book._count?.comments ?? 0,
    publicShareUuid: book.shareLinks[0]?.uuid ?? null,
  }));

  const visibleBookIds = books.map((book) => book.id);
  const participants = shelf.interviews.map(toShelfParticipant);
  const staleness = { now, answerDeadline: shelf.answerDeadline };
  const inProgressAuthors = selectInProgressAuthorNames(
    participants,
    visibleBookIds,
    staleness
  );
  const participantCount = countShelfParticipants(participants, staleness);

  const joinHref = `/join/${shelf.joinToken}?from=shelf`;
  const canManage = await isShelfOwner(shelf.id, shelf.ownerTokenSalt);

  const countdown = shelf.eventDate
    ? getEventCountdown(shelf.eventDate, now)
    : null;
  const countdownLabel =
    countdown === null || countdown.kind === "past"
      ? null
      : countdown.kind === "today"
        ? t("countdown.today")
        : t("countdown.daysLeft", { daysLeft: countdown.daysLeft });

  const formatEventDate = (date: Date) =>
    format.dateTime(date, { dateStyle: "long", timeZone: "UTC" });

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

  // 絵本が1冊でもあれば、曲面の本棚を画面いっぱいに出して、その見出しを
  // ページの h1 にする。下の案内カードの見出しは h2 に下がる。
  const hasShelfHero = books.length > 0;
  const HeaderHeading = hasShelfHero ? "h2" : "h1";

  return (
    <div className="flex flex-col gap-8 py-4">
      {hasShelfHero && (
        // main の上の余白（py-8 + py-4）を打ち消して、ヘッダーの真下から始める。
        <div className="-mt-12">
          <ShelfArchive
            shelfName={shelf.name}
            books={books}
            groups={shelfGroups}
            initialGroup={initialGroup}
            joinHref={joinHref}
            shareUuid={shelf.shareUuid}
            inProgressCount={inProgressAuthors.length}
            isOwner={canManage}
            shelfId={shelf.id}
          />
        </div>
      )}

      <section className="rounded-3xl border border-lavender/15 bg-white p-6 shadow-book sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-3">
            <p className="text-xs font-bold text-accent-deep tracking-wide">{t("header.eyebrow")}</p>
            <HeaderHeading className="app-display text-3xl text-ink">{shelf.name}</HeaderHeading>
            {(shelf.eventDate || shelf.answerDeadline) && (
              <div className="flex flex-wrap items-center gap-3">
                {shelf.eventDate && (
                  <p className="text-sm font-bold text-charcoal">
                    {t("header.eventDate", {
                      date: formatEventDate(shelf.eventDate),
                    })}
                  </p>
                )}
                {shelf.answerDeadline && (
                  <p className="text-sm font-bold text-charcoal">
                    {t("header.answerDeadline", {
                      date: formatEventDate(shelf.answerDeadline),
                    })}
                  </p>
                )}
                {countdownLabel && <CountdownBadge label={countdownLabel} />}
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
              summary={t("participation.summary", {
                participantCount,
                completedCount: books.length,
              })}
              progressLabel={t("participation.progressLabel")}
            />
            {hasShelfHero && inProgressAuthors.length > 0 && (
              <p className="text-sm text-ink-3">
                {inProgressAuthors
                  .map((authorName) => t("inProgress.making", { authorName }))
                  .join(" / ")}
              </p>
            )}
            {!hasShelfHero && (
              <p className="text-base text-charcoal-light max-w-2xl">
                {t("header.description")}
              </p>
            )}
          </div>
          <ShelfJoinCta
            href={joinHref}
            className="btn-primary w-full sm:w-auto"
            shareUuid={shelf.shareUuid}
            location="shelf_header"
          >
            {t("cta.addYourBook")}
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
            initialGroups={shelfGroups}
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

      {/* まだ1冊も無い棚は、空の棚を描かずにカード一覧の「まだありません」と
          「◯◯さんが作成中です」に任せる。 */}
      {!hasShelfHero && (
        <ShelfBookGrid
          shelfName={shelf.name}
          books={books}
          joinHref={joinHref}
          shareUuid={shelf.shareUuid}
          inProgressAuthors={inProgressAuthors}
          isOwner={canManage}
          shelfId={shelf.id}
        />
      )}

      <section className="rounded-3xl border border-line bg-gradient-to-b from-paper-card to-paper-deep p-6 py-9 text-center shadow-book">
        <h2 className="app-display text-2xl text-ink">{t("invite.title")}</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-charcoal-light">
          {t("invite.description")}
        </p>
        <ShelfJoinCta
          href={joinHref}
          className="btn-primary mt-5 w-full sm:w-auto"
          shareUuid={shelf.shareUuid}
          location="shelf_footer"
        >
          {t("cta.joinAndCreate")}
        </ShelfJoinCta>
      </section>

      {/* An organizer opening the shelf on another phone or browser saw no
          management menu and no reason why (UX-09). Ownership is per browser. */}
      {!canManage && (
        <p className="text-center text-xs leading-relaxed text-ink-2">{t("invite.organizerHint")}</p>
      )}
    </div>
  );
}
