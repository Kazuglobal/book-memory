"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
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
  const t = useTranslations("shelfManage");
  const locale = useLocale();
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const message = useMemo(
    () =>
      buildShelfReminderMessage(
        {
          shelfName,
          eventDate,
          answerDeadline,
          participantCount,
          completedCount,
          joinUrl: `${origin}/join/${joinToken}`,
        },
        locale
      ),
    [shelfName, eventDate, answerDeadline, participantCount, completedCount, origin, joinToken, locale]
  );

  return (
    <ShelfMessageCopyCard
      title={t("reminder.title")}
      description={t("reminder.description")}
      message={message}
      copyLabel={t("reminder.copyLabel")}
    />
  );
}
