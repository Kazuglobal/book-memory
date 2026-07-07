// 幹事が LINE などにそのまま貼れる定型文のビルダー。
// シェルフの eventDate は日付のみの DateTime なので、表示は UTC 固定で解釈する
// （shelf ページの EVENT_DATE_FORMATTER と同じ扱い）。

const EVENT_DATE_FORMATTER = new Intl.DateTimeFormat("ja-JP", {
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

export function formatShelfEventDate(
  eventDate: string | Date | null
): string | null {
  if (!eventDate) return null;

  const date = typeof eventDate === "string" ? new Date(eventDate) : eventDate;
  if (Number.isNaN(date.getTime())) return null;

  return EVENT_DATE_FORMATTER.format(date);
}

export interface ShelfInviteMessageParams {
  shelfName: string;
  eventDate: string | Date | null;
  answerDeadline?: string | Date | null;
  joinUrl: string;
  shareUrl: string;
}

export function buildShelfInviteMessage(
  params: ShelfInviteMessageParams
): string {
  const dateLabel = formatShelfEventDate(params.eventDate);
  const deadlineLabel = formatShelfEventDate(params.answerDeadline ?? null);
  const opening = dateLabel
    ? `ひさしぶり！${dateLabel}の会に向けて、それぞれの「今」を絵本にして持ち寄る本棚をつくりました📖`
    : `ひさしぶり！それぞれの「今」を絵本にして持ち寄る本棚をつくりました📖`;

  return [
    `【${params.shelfName}】`,
    opening,
    `基本5問・約3分。答えるだけで、AIがあなたの近況を絵本にしてくれます。`,
    ...(deadlineLabel ? [`回答の締切は${deadlineLabel}です。`] : []),
    ``,
    `▼参加はこちら（名前を入れて答えるだけ）`,
    params.joinUrl,
    ``,
    `▼できあがった絵本はここに並びます`,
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
  params: ShelfReminderMessageParams
): string {
  const deadlineLabel = formatShelfEventDate(params.answerDeadline);
  const eventLabel = formatShelfEventDate(params.eventDate);

  const urgency = deadlineLabel
    ? `回答の締切は${deadlineLabel}です。まだの人は、お早めに！`
    : eventLabel
      ? `${eventLabel}の会までに全員分がそろうよう、早めの回答をお願いします！`
      : `早めの回答をお願いします！`;

  return [
    `【${params.shelfName}】絵本がまだの人へ、リマインドです🔔`,
    ...(params.participantCount > 0
      ? [
          `いま${params.participantCount}人が参加して、${params.completedCount}冊が完成しています。`,
        ]
      : []),
    urgency,
    `基本5問・約3分。答えるだけで、AIがあなたの近況を絵本にしてくれます。`,
    ``,
    `▼参加はこちら（名前を入れて答えるだけ）`,
    params.joinUrl,
  ].join("\n");
}
