// 幹事が LINE などにそのまま貼れる定型文のビルダー。
// シェルフの eventDate は日付のみの DateTime なので、表示は UTC 固定で解釈する
// （shelf ページの EVENT_DATE_FORMATTER と同じ扱い）。

import { DEFAULT_LOCALE, type SupportedLocale } from "@/lib/i18n";

const EVENT_DATE_FORMATTERS: Record<SupportedLocale, Intl.DateTimeFormat> = {
  ja: new Intl.DateTimeFormat("ja-JP", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }),
  en: new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }),
};

export function formatShelfEventDate(
  eventDate: string | Date | null,
  locale: SupportedLocale = DEFAULT_LOCALE
): string | null {
  if (!eventDate) return null;

  const date = typeof eventDate === "string" ? new Date(eventDate) : eventDate;
  if (Number.isNaN(date.getTime())) return null;

  return EVENT_DATE_FORMATTERS[locale].format(date);
}

interface ShelfMessageCopy {
  inviteHeader: (shelfName: string) => string;
  inviteOpeningWithDate: (dateLabel: string) => string;
  inviteOpeningNoDate: string;
  pitch: string;
  deadlineNotice: (deadlineLabel: string) => string;
  joinHeading: string;
  shelfHeading: string;
  reminderHeader: (shelfName: string) => string;
  reminderProgress: (participantCount: number, completedCount: number) => string;
  urgencyDeadline: (deadlineLabel: string) => string;
  urgencyEvent: (eventLabel: string) => string;
  urgencyDefault: string;
}

// ja の文面は従来のリテラルをそのまま移設したもの（バイト単位で不変に保つこと）。
const SHELF_MESSAGE_COPY: Record<SupportedLocale, ShelfMessageCopy> = {
  ja: {
    inviteHeader: (shelfName) => `【${shelfName}】`,
    inviteOpeningWithDate: (dateLabel) =>
      `ひさしぶり！${dateLabel}の会に向けて、それぞれの「今」を絵本にして持ち寄る本棚をつくりました📖`,
    inviteOpeningNoDate: `ひさしぶり！それぞれの「今」を絵本にして持ち寄る本棚をつくりました📖`,
    pitch: `基本5問・約3分。答えるだけで、AIがあなたの卒業後の歩みを絵本にしてくれます。`,
    deadlineNotice: (deadlineLabel) => `回答の締切は${deadlineLabel}です。`,
    joinHeading: `▼参加はこちら（名前を入れて答えるだけ）`,
    shelfHeading: `▼できあがった絵本はここに並びます`,
    reminderHeader: (shelfName) =>
      `【${shelfName}】絵本がまだの人へ、リマインドです🔔`,
    reminderProgress: (participantCount, completedCount) =>
      `いま${participantCount}人が参加して、${completedCount}冊が完成しています。`,
    urgencyDeadline: (deadlineLabel) =>
      `回答の締切は${deadlineLabel}です。まだの人は、お早めに！`,
    urgencyEvent: (eventLabel) =>
      `${eventLabel}の会までに全員分がそろうよう、早めの回答をお願いします！`,
    urgencyDefault: `早めの回答をお願いします！`,
  },
  en: {
    inviteHeader: (shelfName) => `[${shelfName}]`,
    inviteOpeningWithDate: (dateLabel) =>
      `Long time no see! Ahead of our get-together on ${dateLabel}, we made a shelf where everyone turns their "now" into a memory book 📖`,
    inviteOpeningNoDate: `Long time no see! We made a shelf where everyone turns their "now" into a memory book 📖`,
    pitch: `Just 5 questions, about 3 minutes. Answer them and AI turns your recent life into a memory book.`,
    deadlineNotice: (deadlineLabel) => `Answers are due by ${deadlineLabel}.`,
    joinHeading: `▼ Join here (just enter your name and answer)`,
    shelfHeading: `▼ Finished memory books will appear here`,
    reminderHeader: (shelfName) =>
      `[${shelfName}] A friendly reminder for everyone whose memory book isn't done yet 🔔`,
    reminderProgress: (participantCount, completedCount) =>
      `So far ${participantCount} people have joined and ${completedCount} memory books are finished.`,
    urgencyDeadline: (deadlineLabel) =>
      `Answers are due by ${deadlineLabel} — if you haven't answered yet, please do so soon!`,
    urgencyEvent: (eventLabel) =>
      `Let's have everyone's memory book ready before the get-together on ${eventLabel} — please answer soon!`,
    urgencyDefault: `Please answer as soon as you can!`,
  },
};

export interface ShelfInviteMessageParams {
  shelfName: string;
  eventDate: string | Date | null;
  answerDeadline?: string | Date | null;
  joinUrl: string;
  shareUrl: string;
}

export function buildShelfInviteMessage(
  params: ShelfInviteMessageParams,
  locale: SupportedLocale = DEFAULT_LOCALE
): string {
  const copy = SHELF_MESSAGE_COPY[locale];
  const dateLabel = formatShelfEventDate(params.eventDate, locale);
  const deadlineLabel = formatShelfEventDate(
    params.answerDeadline ?? null,
    locale
  );
  const opening = dateLabel
    ? copy.inviteOpeningWithDate(dateLabel)
    : copy.inviteOpeningNoDate;

  return [
    copy.inviteHeader(params.shelfName),
    opening,
    copy.pitch,
    ...(deadlineLabel ? [copy.deadlineNotice(deadlineLabel)] : []),
    ``,
    copy.joinHeading,
    params.joinUrl,
    ``,
    copy.shelfHeading,
    params.shareUrl,
  ].join("\n");
}

export interface ShelfReminderMessageParams {
  shelfName: string;
  eventDate: string | Date | null;
  answerDeadline: string | Date | null;
  participantCount: number;
  completedCount: number;
  joinUrl: string;
}

export function buildShelfReminderMessage(
  params: ShelfReminderMessageParams,
  locale: SupportedLocale = DEFAULT_LOCALE
): string {
  const copy = SHELF_MESSAGE_COPY[locale];
  const deadlineLabel = formatShelfEventDate(params.answerDeadline, locale);
  const eventLabel = formatShelfEventDate(params.eventDate, locale);

  const urgency = deadlineLabel
    ? copy.urgencyDeadline(deadlineLabel)
    : eventLabel
      ? copy.urgencyEvent(eventLabel)
      : copy.urgencyDefault;

  return [
    copy.reminderHeader(params.shelfName),
    ...(params.participantCount > 0
      ? [copy.reminderProgress(params.participantCount, params.completedCount)]
      : []),
    urgency,
    copy.pitch,
    ``,
    copy.joinHeading,
    params.joinUrl,
  ].join("\n");
}
