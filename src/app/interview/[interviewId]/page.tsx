import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import InterviewChat from "@/components/InterviewChat";
import FunnelSteps from "@/components/FunnelSteps";
import type { TurnData } from "@/types";
import { canEditInterviewById } from "@/lib/interviewOwnership";
import { localizedPathname } from "@/lib/localeResolution";

interface Props {
  params: Promise<{ interviewId: string }>;
}

export default async function InterviewPage({ params }: Props) {
  const { interviewId } = await params;
  const canEdit = await canEditInterviewById(interviewId);

  if (!canEdit) {
    notFound();
    return null;
  }

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    include: { turns: { orderBy: { turnIndex: "asc" } } },
  });

  if (!interview) {
    notFound();
    return null;
  }

  const turns: TurnData[] = interview.turns.map((turn) => ({
    id: turn.id,
    turnIndex: turn.turnIndex,
    role: turn.role as "assistant" | "user",
    content: turn.content,
  }));

  const t = await getTranslations("interview.page");
  const locale = await getLocale();

  return (
    <section className="interview-page">
      <FunnelSteps current={1} />
      <div className="interview-page__intro">
        <p className="interview-page__eyebrow">{t("eyebrow")}</p>
        <h1>
          {t.rich("title", {
            nowrap: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
          })}
        </h1>
        <p>{t("intro")}</p>
        <p className="interview-page__ai-note">
          {t.rich("aiNote", {
            privacy: (chunks) => (
              <a href={localizedPathname("/legal/privacy", locale)}>{chunks}</a>
            ),
          })}
        </p>
      </div>
      <InterviewChat
        interviewId={interview.id}
        initialTurns={turns}
        initialStatus={interview.status}
      />
    </section>
  );
}
