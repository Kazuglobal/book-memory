// 本棚の回答期限（answerDeadline）は「目安」。過ぎても参加・インタビュー・決済は
// 止めない（同窓会当日に追加で参加したい人がいるため。2026-09-27 事業者判断）。
// ここでは「期限日を過ぎたか」だけを判定し、参加ページでやわらかい注記を出す。
//
// answerDeadline は日付だけの値を UTC 0 時で保存している（表示も UTC で整形）。
// 期限日の終わりまでは期限内とし、利用者の暦日は日本時間で数える。

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isAnswerDeadlinePassed(
  answerDeadline: Date | null | undefined,
  now: Date = new Date()
): boolean {
  if (!answerDeadline || Number.isNaN(answerDeadline.getTime())) return false;
  const deadlineDay = toUtcDateKey(answerDeadline);
  const todayInJapan = toUtcDateKey(new Date(now.getTime() + JST_OFFSET_MS));
  return todayInJapan > deadlineDay;
}
