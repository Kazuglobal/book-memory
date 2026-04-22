import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import StyleSelector from "@/components/StyleSelector";
import { canEditInterviewById } from "@/lib/interviewOwnership";

interface Props {
  params: { interviewId: string };
}

export default async function StyleSelectPage({ params }: Props) {
  const canEdit = await canEditInterviewById(params.interviewId);

  if (!canEdit) notFound();

  const interview = await prisma.interview.findUnique({
    where: { id: params.interviewId },
  });

  if (!interview) notFound();

  if (interview.status !== "completed") {
    redirect(`/interview/${params.interviewId}`);
  }

  // Check if book already exists for this interview
  const existingBook = await prisma.book.findFirst({
    where: {
      interviewId: params.interviewId,
      isLatest: true,
      status: { in: ["generating", "completed", "partial"] },
    },
    orderBy: { createdAt: "desc" },
  });

  if (existingBook) {
    redirect(`/generate/${existingBook.id}`);
  }

  return (
    <div className="py-4">
      <h1 className="text-2xl font-bold text-sumi mb-2">
        絵のスタイルを選んでください
      </h1>
      <p className="text-sumi-light mb-6">
        お好みの絵柄を選ぶと、絵本の制作がはじまります。
      </p>
      <StyleSelector interviewId={params.interviewId} />
    </div>
  );
}
