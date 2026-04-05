import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import InterviewChat from "@/components/InterviewChat";
import type { TurnData } from "@/types";

interface Props {
  params: { interviewId: string };
}

export default async function InterviewPage({ params }: Props) {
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
        あなたの思い出を聞かせてください
      </h1>
      <p className="text-sumi-light mb-6">
        5つの質問に答えるだけで、すてきな絵本ができあがります。
      </p>
      <InterviewChat
        interviewId={interview.id}
        initialTurns={turns}
        initialStatus={interview.status}
      />
    </div>
  );
}
