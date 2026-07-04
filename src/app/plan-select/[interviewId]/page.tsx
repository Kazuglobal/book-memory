import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import PlanSelector from "@/components/PlanSelector";
import FunnelSteps from "@/components/FunnelSteps";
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
    <section className="plan-select-page">
      <FunnelSteps current={3} />
      <div className="plan-select-page__intro">
        <p>プラン選択</p>
        <h1>
          絵本の<span className="whitespace-nowrap">ボリュームを選ぶ</span>
        </h1>
        <span>
          ページ数だけが違います。どのプランでも、本文・イラスト・共有リンクまですべて含まれます。
        </span>
      </div>
      <PlanSelector
        interviewId={interviewId}
        illustrationStyle={style}
        answerCount={answerCount}
      />
    </section>
  );
}
