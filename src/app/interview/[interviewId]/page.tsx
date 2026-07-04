import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import InterviewChat from "@/components/InterviewChat";
import FunnelSteps from "@/components/FunnelSteps";
import type { TurnData } from "@/types";
import { canEditInterviewById } from "@/lib/interviewOwnership";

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

  const turns: TurnData[] = interview.turns.map((t) => ({
    id: t.id,
    turnIndex: t.turnIndex,
    role: t.role as "assistant" | "user",
    content: t.content,
  }));

  return (
    <section className="interview-page">
      <FunnelSteps current={1} />
      <div className="interview-page__intro">
        <p className="interview-page__eyebrow">インタビュー</p>
        <h1>
          あなたの人生を<span className="whitespace-nowrap">絵本にしよう</span>
        </h1>
        <p>久しぶりに会った友達に話すように、気軽に答えてみてください。</p>
      </div>
      <InterviewChat
        interviewId={interview.id}
        initialTurns={turns}
        initialStatus={interview.status}
      />
    </section>
  );
}
