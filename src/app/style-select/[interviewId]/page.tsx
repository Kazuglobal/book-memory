import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import StyleSelector from "@/components/StyleSelector";
import FunnelSteps from "@/components/FunnelSteps";
import FunnelBackLink from "@/components/FunnelBackLink";
import { canEditInterviewById } from "@/lib/interviewOwnership";
import { isValidIllustrationStyle } from "@/lib/validation";

interface Props {
  params: Promise<{ interviewId: string }>;
  searchParams: Promise<{ style?: string }>;
}

export default async function StyleSelectPage({ params, searchParams }: Props) {
  const { interviewId } = await params;
  const { style: requestedStyle } = await searchParams;
  const canEdit = await canEditInterviewById(interviewId);

  if (!canEdit) {
    notFound();
    return null;
  }

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
  });

  if (!interview) {
    notFound();
    return null;
  }

  if (interview.status !== "completed") {
    redirect(`/interview/${interviewId}`);
    return null;
  }

  // Check if book already exists for this interview
  const existingBook = await prisma.book.findFirst({
    where: {
      interviewId,
      isLatest: true,
      status: { in: ["generating", "completed", "partial"] },
    },
    orderBy: { createdAt: "desc" },
  });

  if (existingBook) {
    redirect(`/generate/${existingBook.id}`);
  }

  const t = await getTranslations("styleSelect");
  const tBack = await getTranslations("funnel.back");
  // プラン選択から戻ったとき、選んでいた絵柄を復元する（不正値は無視）
  const initialStyle =
    requestedStyle && isValidIllustrationStyle(requestedStyle) ? requestedStyle : null;

  return (
    <section className="style-select-page">
      <FunnelSteps current={2} />
      <FunnelBackLink
        href={`/interview/${interviewId}`}
        label={tBack("toInterview")}
        ariaLabel={tBack("aria")}
      />
      <div className="style-select-page__intro">
        <p>{t("intro.eyebrow")}</p>
        <h1>{t("intro.title")}</h1>
        <span>{t("intro.subtitle")}</span>
      </div>
      <StyleSelector interviewId={interviewId} initialStyle={initialStyle} />
    </section>
  );
}
