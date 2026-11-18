// Pure helpers for the public shelf page (reunion context display).

/**
 * 本棚に並ぶ本の条件（Prisma の Book の where）。棚のページ /shelf/[shareUuid] と、
 * 持ち主のページ /book の表紙の巻数（No.xx）で同じものを使う。最新版で、完成（一部
 * 生成を含む）していて、期限内の公開 ShareLink がある本だけが並ぶ。
 */
export function shelfDisplayedBookWhere(now: Date) {
  return {
    isLatest: true,
    status: { in: ["completed", "partial"] },
    shareLinks: {
      some: {
        isPublic: true,
        expiresAt: { gt: now },
      },
    },
  };
}

export type EventCountdown =
  | { kind: "upcoming"; daysLeft: number }
  | { kind: "today" }
  | { kind: "past" };

const JST_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toUtcDayNumber(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

// eventDate is stored as UTC midnight of the calendar date chosen by the
// organizer; "today" is evaluated in JST where the reunions take place.
export function getEventCountdown(eventDate: Date, now: Date): EventCountdown {
  const eventDay = toUtcDayNumber(eventDate.toISOString().slice(0, 10));
  const today = toUtcDayNumber(JST_DATE_FORMATTER.format(now));
  const daysLeft = eventDay - today;

  if (daysLeft > 0) return { kind: "upcoming", daysLeft };
  if (daysLeft === 0) return { kind: "today" };
  return { kind: "past" };
}

export interface ShelfParticipant {
  authorName: string | null;
  interviewStatus: string;
  latestBookId: string | null;
  latestBookStatus: string | null;
  /** Last activity of the interview; used to retire stale "作成中" entries. */
  lastActivityAt?: Date;
}

/** The shelf page's interview row (Prisma select) for one participant. */
export interface ShelfInterviewRow {
  authorName: string | null;
  status: string;
  updatedAt: Date;
  /** isLatest books, at most one. */
  books: Array<{ id: string; status: string }>;
  /** Newest turn first, at most one. */
  turns: Array<{ createdAt: Date }>;
}

export function toShelfParticipant(row: ShelfInterviewRow): ShelfParticipant {
  // Answering only inserts InterviewTurn rows; Interview.updatedAt moves on
  // joining, finishing and preview, not on each answer.
  const lastTurnAt = row.turns[0]?.createdAt;
  return {
    authorName: row.authorName,
    interviewStatus: row.status,
    latestBookId: row.books[0]?.id ?? null,
    latestBookStatus: row.books[0]?.status ?? null,
    lastActivityAt: lastTurnAt && lastTurnAt > row.updatedAt ? lastTurnAt : row.updatedAt,
  };
}

const DAY_MS = 86_400_000;
// UX-09: nothing ever marks an interview "abandoned", so someone who joined and
// never paid stayed "作成中" forever. Retire them at display time instead
// (no DB write): after 14 quiet days, or 3 days past the answer deadline.
const STALE_AFTER_MS = 14 * DAY_MS;
const DEADLINE_GRACE_MS = 3 * DAY_MS;

function isStaleWithoutBook(
  participant: ShelfParticipant,
  now: Date,
  answerDeadline: Date | null
): boolean {
  if (participant.latestBookId !== null) return false;
  if (answerDeadline && now.getTime() > answerDeadline.getTime() + DEADLINE_GRACE_MS) {
    return true;
  }
  return Boolean(
    participant.lastActivityAt &&
      now.getTime() - participant.lastActivityAt.getTime() > STALE_AFTER_MS
  );
}

// Participants who are still interviewing or whose latest book is actively
// generating are shown as "作成中". Finished, failed, private, removed,
// abandoned and stale entries must not leave permanent placeholders.
export function selectInProgressAuthorNames(
  participants: ShelfParticipant[],
  visibleBookIds: string[],
  staleness?: { now: Date; answerDeadline: Date | null }
): string[] {
  const visible = new Set(visibleBookIds);
  const names = participants
    .filter(
      (participant) =>
        participant.interviewStatus !== "abandoned" &&
        !(staleness && isStaleWithoutBook(participant, staleness.now, staleness.answerDeadline)) &&
        (participant.latestBookId === null ||
          (participant.latestBookStatus === "generating" &&
            !visible.has(participant.latestBookId)))
    )
    .map((participant) => participant.authorName?.trim() ?? "")
    .filter((name) => name.length > 0);

  return [...new Set(names)];
}

/**
 * How many people joined the shelf. Each named interview counts (two people
 * may share a display name), but someone who left without a book — the same
 * staleness rule as "作成中" — no longer keeps the count from settling (UX-09).
 */
export function countShelfParticipants(
  participants: ShelfParticipant[],
  staleness: { now: Date; answerDeadline: Date | null }
): number {
  return participants.filter(
    (participant) =>
      (participant.authorName?.trim().length ?? 0) > 0 &&
      participant.interviewStatus !== "abandoned" &&
      !isStaleWithoutBook(participant, staleness.now, staleness.answerDeadline)
  ).length;
}
