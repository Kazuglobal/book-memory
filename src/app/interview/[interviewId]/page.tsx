import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import InterviewChat from "@/components/InterviewChat";
import type { TurnData } from "@/types";
import { canEditInterviewById } from "@/lib/interviewOwnership";

interface Props {
  params: { interviewId: string };
}

export default async function InterviewPage({ params }: Props) {
  const canEdit = await canEditInterviewById(params.interviewId);

  if (!canEdit) notFound();

  const interview = await prisma.interview.findUnique({
    where: { id: params.interviewId },
    include: { turns: { orderBy: { turnIndex: "asc" } } },
  });

  if (!interview) notFound();

  const turns: TurnData[] = interview.turns.map((t) => ({
    id: t.id,
    turnIndex: t.turnIndex,
    role: t.role as "assistant" | "user",
    content: t.content,
  }));

  return (
    <div className="py-4">
      <h1 className="text-2xl font-bold text-sumi mb-2">
        あなたの人生を絵本にしよう
      </h1>
      <p className="text-sumi-light mb-6">
        久しぶりに会った友達に話すように、気軽に答えてみてください。
      </p>
      <InterviewChat
        interviewId={interview.id}
        initialTurns={turns}
        initialStatus={interview.status}
      />
    </div>
  );
}
