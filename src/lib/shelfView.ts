// Pure helpers for the public shelf page (reunion context display).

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
}

// Participants who are still interviewing or whose latest book is actively
// generating are shown as "作成中". Finished, failed, private, removed, and
// abandoned entries must not leave permanent placeholders.
export function selectInProgressAuthorNames(
  participants: ShelfParticipant[],
  visibleBookIds: string[]
): string[] {
  const visible = new Set(visibleBookIds);
  const names = participants
    .filter(
      (participant) =>
        participant.interviewStatus !== "abandoned" &&
        (participant.latestBookId === null ||
          (participant.latestBookStatus === "generating" &&
            !visible.has(participant.latestBookId)))
    )
    .map((participant) => participant.authorName?.trim() ?? "")
    .filter((name) => name.length > 0);

  return [...new Set(names)];
}
