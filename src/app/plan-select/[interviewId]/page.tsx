import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import PlanSelector from "@/components/PlanSelector";
import { canEditInterviewById } from "@/lib/interviewOwnership";

interface Props {
  params: Promise<{ interviewId: string }>;
  searchParams: Promise<{ style?: string }>;
}

export default async function PlanSelectPage({ params, searchParams }: Props) {
  const { interviewId } = await params;
  const { style: requestedStyle } = await searchParams;
  const canEdit = await canEditInterviewById(interviewId);

  if (!canEdit) {
    notFound();
    return null;
  }

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    include: { turns: true },
  });

  if (!interview || interview.status !== "completed") {
    notFound();
    return null;
  }

  const style = requestedStyle || "watercolor";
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
        interviewId={interviewId}
        illustrationStyle={style}
        answerCount={answerCount}
      />
    </div>
  );
}
