import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import PlanSelector from "@/components/PlanSelector";
import { canEditInterviewById } from "@/lib/interviewOwnership";

interface Props {
  params: { interviewId: string };
  searchParams: { style?: string };
}

export default async function PlanSelectPage({ params, searchParams }: Props) {
  const canEdit = await canEditInterviewById(params.interviewId);

  if (!canEdit) notFound();

  const interview = await prisma.interview.findUnique({
    where: { id: params.interviewId },
    include: { turns: true },
  });

  if (!interview || interview.status !== "completed") notFound();

  const style = searchParams.style || "watercolor";
  const answerCount = interview.turns.filter((t) => t.role === "user").length;

  return (
    <div className="py-4">
      <h1 className="text-2xl font-bold text-sumi mb-2">
        プランを選んでください
      </h1>
      <p className="text-sumi-light mb-6">
        回答数に合わせたおすすめプランを表示しています。
      </p>
      <PlanSelector
        interviewId={params.interviewId}
        illustrationStyle={style}
        answerCount={answerCount}
      />
    </div>
  );
}
