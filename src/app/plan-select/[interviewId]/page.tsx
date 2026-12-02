import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import PlanSelector from "@/components/PlanSelector";
import FunnelSteps from "@/components/FunnelSteps";
import FunnelBackLink from "@/components/FunnelBackLink";
import FreeBookCard from "@/components/FreeBookCard";
import PackRedeemCard from "@/components/PackRedeemCard";
import { canEditInterviewById } from "@/lib/interviewOwnership";
import { findRedeemableShelfPackSeat } from "@/lib/shelfPackEligibility";
import { findActiveBookId } from "@/lib/funnelGate";
import { hasFreeBookDailyQuota } from "@/lib/geminiQuota";
import { getTurnstileSiteKey } from "@/lib/turnstile";
import { isValidIllustrationStyle } from "@/lib/validation";

async function readRequestHeader(name: string): Promise<string | null> {
  try {
    return (await headers()).get(name);
  } catch {
    return null;
  }
}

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

  if (!interview) {
    notFound();
    return null;
  }

  // UX-10: the same guards as the style step, so no URL lands on a dead end.
  if (interview.status !== "completed") {
    redirect(`/interview/${interviewId}`);
    return null;
  }

  const existingBookId = await findActiveBookId(interviewId);
  if (existingBookId) {
    redirect(`/generate/${existingBookId}`);
    return null;
  }

  // A missing or tampered style used to fall back to watercolor silently (or
  // fail only at checkout): ask for it on the style step instead.
  if (!requestedStyle || !isValidIllustrationStyle(requestedStyle)) {
    redirect(`/style-select/${interviewId}`);
    return null;
  }
  const style = requestedStyle;
  const answerCount = interview.turns.filter((turn) => turn.role === "user").length;
  // Only a seat this participant can really redeem: offering one the redeem
  // step refuses would hide the free card and leave card payment only.
  const packSeat = interview.shelfId
    ? await findRedeemableShelfPackSeat({
        shelfId: interview.shelfId,
        interviewId,
        cookieHeader: await readRequestHeader("cookie"),
      })
    : null;
  const nonce = (await readRequestHeader("x-nonce")) ?? undefined;
  const turnstileSiteKey = getTurnstileSiteKey();
  const dailyQuotaAvailable = await hasFreeBookDailyQuota();
  const t = await getTranslations("planSelect");
  const tBack = await getTranslations("funnel.back");

  return (
    <section className="plan-select-page">
      <FunnelSteps current={3} />
      <FunnelBackLink
        href={`/style-select/${interviewId}?style=${encodeURIComponent(style)}`}
        label={tBack("toStyle")}
        ariaLabel={tBack("aria")}
      />
      <div className="plan-select-page__intro">
        <p>{t("intro.kicker")}</p>
        <h1>
          {t.rich("intro.title", {
            nowrap: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
          })}
        </h1>
        <span>{t("intro.description")}</span>
      </div>
      {packSeat && (
        <div className="mx-auto mb-6 w-full max-w-2xl">
          <PackRedeemCard
            interviewId={interviewId}
            illustrationStyle={style}
            plan={packSeat.plan}
            seatsLeft={packSeat.seatsLeft}
          />
        </div>
      )}
      {/* Not beside a prepaid seat: a free book would put that seat out of reach. */}
      {!packSeat && (
        <div className="mx-auto mb-8 w-full max-w-2xl">
          <FreeBookCard
            interviewId={interviewId}
            illustrationStyle={style}
            turnstileSiteKey={turnstileSiteKey}
            nonce={nonce}
            dailyQuotaAvailable={dailyQuotaAvailable}
            isShelfInterview={Boolean(interview.shelfId)}
          />
        </div>
      )}
      <PlanSelector
        interviewId={interviewId}
        illustrationStyle={style}
        answerCount={answerCount}
      />
    </section>
  );
}
