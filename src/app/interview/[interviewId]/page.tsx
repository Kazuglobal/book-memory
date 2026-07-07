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
          いまのあなたを<span className="whitespace-nowrap">絵本にしよう</span>
        </h1>
        <p>
          久しぶりに会った友達に話すように、いまの近況を気軽に教えてください。基本は5問・約3分です。
        </p>
        <p className="interview-page__ai-note">
          入力した内容は、質問・本文・イラストの生成のために外部AIサービス（Google Gemini）で処理されます。
          詳しくは<a href="/legal/privacy">プライバシーポリシー</a>をご覧ください。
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
