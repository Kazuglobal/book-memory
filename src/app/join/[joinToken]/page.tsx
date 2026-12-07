import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import ShelfJoinForm from "@/components/ShelfJoinForm";
import { prisma } from "@/lib/prisma";
import { isAnswerDeadlinePassed } from "@/lib/shelfDeadline";
import { deserializeShelfGroups, requestedShelfGroup } from "@/lib/shelfGroups";
import { isValidUuid } from "@/lib/validation";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function JoinShelfPage({
  params,
  searchParams,
}: {
  params: Promise<{ joinToken: string }>;
  searchParams?: Promise<{ group?: string | string[] }>;
}) {
  const { joinToken } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  if (!isValidUuid(joinToken)) {
    notFound();
  }

  const shelf = await prisma.shelf.findUnique({
    where: { joinToken },
    select: {
      id: true,
      name: true,
      groupsJson: true,
      joinToken: true,
      shareUuid: true,
      answerDeadline: true,
    },
  });

  if (!shelf) {
    notFound();
  }

  const groups = deserializeShelfGroups(shelf.groupsJson);
  const requestedGroup = requestedShelfGroup(resolvedSearchParams?.group);
  const initialGroup = requestedGroup && groups.includes(requestedGroup) ? requestedGroup : null;

  const t = await getTranslations("shelfJoin.page");
  const format = await getFormatter();
  // The deadline is a date-only DateTime, so it is rendered in UTC — the same
  // interpretation formatShelfEventDate applies for the LINE message builders.
  const deadlineLabel = shelf.answerDeadline
    ? format.dateTime(shelf.answerDeadline, {
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      })
    : null;

  return (
    <div className="flex flex-col gap-8 py-4">
      <section className="relative border-l-[3px] border-ink pl-[18px] space-y-2">
        <span aria-hidden className="absolute -left-[3px] top-0 h-8 w-[3px] bg-mint" />
        <p className="text-xs font-bold text-ink-3">{t("eyebrow")}</p>
        <h1 className="app-display text-[2.05rem] leading-[1.32] text-ink [text-wrap:balance]">
          {t.rich("title", {
            nowrap: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
          })}
        </h1>
        <p className="text-base text-ink-2 max-w-2xl leading-loose">{t("lead")}</p>
        {deadlineLabel && (
          <p className="inline-flex items-center gap-2 rounded-full bg-coral/10 px-4 py-2 text-sm font-bold text-accent-deep">
            {t("deadline", { deadline: deadlineLabel })}
          </p>
        )}
        {/* F-5: 期限は目安。過ぎても参加はできる（当日の追加参加を妨げない）。 */}
        {deadlineLabel && isAnswerDeadlinePassed(shelf.answerDeadline) && (
          <p role="note" className="text-sm text-ink-2 max-w-2xl leading-relaxed">
            {t("deadlinePassed", { deadline: deadlineLabel })}
          </p>
        )}
      </section>

      <ShelfJoinForm
        shelfName={shelf.name}
        joinToken={shelf.joinToken}
        groups={groups}
        initialGroup={initialGroup}
      />

      {/* F-4+: 作る前でも、作ったあとでも、みんなの本棚をのぞける。 */}
      <p className="text-center text-sm">
        <a href={`/shelf/${shelf.shareUuid}`} className="inline-flex min-h-11 items-center font-bold text-ink-2 underline">
          {t("shelfLink", { name: shelf.name })}
        </a>
      </p>
    </div>
  );
}
