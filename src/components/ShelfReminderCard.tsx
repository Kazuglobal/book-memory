"use client";

import { useMemo } from "react";
import { buildShelfReminderMessage } from "@/lib/shelfMessages";
import ShelfMessageCopyCard from "@/components/ShelfMessageCopyCard";

type Props = {
  shelfName: string;
  eventDate: string | null;
  answerDeadline: string | null;
  participantCount: number;
  completedCount: number;
  joinToken: string;
};

export default function ShelfReminderCard({
  shelfName,
  eventDate,
  answerDeadline,
  participantCount,
  completedCount,
  joinToken,
}: Props) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const message = useMemo(
    () =>
      buildShelfReminderMessage({
        shelfName,
        eventDate,
        answerDeadline,
        participantCount,
        completedCount,
        joinUrl: `${origin}/join/${joinToken}`,
      }),
    [shelfName, eventDate, answerDeadline, participantCount, completedCount, origin, joinToken]
  );

  return (
    <ShelfMessageCopyCard
      title="リマインド文面（まだの人への声かけ用）"
      description="参加人数と完成冊数、締切入りの文面です。LINEグループにそのまま貼れます。"
      message={message}
      copyLabel="リマインド文面をコピー"
    />
  );
}
