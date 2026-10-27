import Image from "next/image";
import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import MemoryFlowScene from "@/components/generation/MemoryFlowScene";
import type { GenerationPhase } from "@/lib/generationStatus";

type Props = {
  phase: GenerationPhase;
  progressPercent: number;
  totalPages?: number;
  completedPages?: number;
  failedPages?: number;
  activePages?: number;
  title?: string;
  description?: string;
  estimatedRemainingLabel?: string;
  /**
   * True while the book is still being made and this page will open it by
   * itself. A failed or partial book must not promise that.
   */
  waiting?: boolean;
};

type GenerationTranslator = ReturnType<typeof useTranslations<"generation">>;

const STEP_PHASES = ["writing", "illustrating", "finishing"] as const;

export default function GenerationBookStage({
  phase,
  progressPercent,
  totalPages = 0,
  completedPages = 0,
  failedPages = 0,
  activePages = 0,
  title,
  description,
  estimatedRemainingLabel,
  waiting = phase !== "done" && phase !== "failed",
}: Props) {
  const t = useTranslations("generation");
  const safeProgress = Math.max(0, Math.min(100, progressPercent));
  const activeStepIndex = getActiveStepIndex(phase);
  const isTerminal = phase === "done" || phase === "failed";
  const style = {
    "--generation-progress": `${safeProgress}%`,
  } as CSSProperties;

  return (
    <section className={`generation-workshop generation-workshop--${phase}`} style={style}>
      {/* Only the header is live: the rest of the stage re-renders on every
          poll and would otherwise be read out again and again. */}
      <header className="generation-workshop__header" aria-live="polite">
        <h1>
          {phase === "done"
            ? t("header.done")
            : phase === "failed"
              ? t("header.failed")
              : t("header.inProgress")}
        </h1>
        <p className="generation-workshop__estimate">
          {formatEstimatedRemainingLabel(t, estimatedRemainingLabel)}
        </p>
      </header>

      <MemoryFlowScene phase={phase} />

      <ol className="generation-workshop__steps" aria-label={t("steps.ariaLabel")}>
        {STEP_PHASES.map((stepPhase, index) => {
          const status = getStepStatus(index, activeStepIndex, phase);
          const activeDescription = getActiveDescription({
            t,
            phase,
            totalPages,
            completedPages,
            activePages,
            fallback: description,
          });

          return (
            <li
              key={stepPhase}
              className={`generation-workshop__step generation-workshop__step--${status}`}
              aria-current={status === "active" ? "step" : undefined}
            >
              <span className="generation-workshop__step-marker" aria-hidden="true" />
              <div>
                <h2>{t(`steps.${stepPhase}.label`)}</h2>
                {status === "active" && !isTerminal && (
                  <p>{activeDescription ?? t(`steps.${stepPhase}.description`)}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* A stopped book has no meaningful percentage (the API reports 100). */}
      {phase !== "failed" && (
        <div className="generation-workshop__meter" aria-label={t("meter.ariaLabel")}>
          <div
            className="generation-workshop__meter-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={safeProgress}
            aria-label={t("meter.valueAriaLabel", { percent: safeProgress })}
          >
            <div className="generation-workshop__meter-fill" />
          </div>
          <div className="generation-workshop__meter-row">
            <span>{safeProgress}%</span>
            <span>{title ?? t(`phaseLabels.${phase}`)}</span>
          </div>
          {failedPages > 0 && (
            <p className="generation-workshop__page-note">
              {t("meter.failedPagesNote", { count: failedPages })}
            </p>
          )}
        </div>
      )}

      {waiting && (
        <div className="generation-workshop__reassurance">
          <span className="generation-workshop__sprig" aria-hidden="true">
            <Image
              src="/generated/generation-sprig.png"
              width={1536}
              height={1024}
              sizes="140px"
              alt=""
            />
          </span>
          <p>{t("reassurance.progressVisible")}</p>
          <p>{t("reassurance.autoOpen")}</p>
        </div>
      )}
    </section>
  );
}

function formatEstimatedRemainingLabel(
  t: GenerationTranslator,
  label?: string
): string {
  if (!label) return t("estimate.checking");
  // The ja estimate strings carry a "目安: " prefix that this compact header
  // line drops; en strings have no prefix and pass through unchanged.
  return label.replace(/^目安:\s*/, "");
}

function getActiveStepIndex(phase: GenerationPhase): number {
  if (phase === "illustrating") return 1;
  if (phase === "finishing" || phase === "done") return 2;
  return 0;
}

function getStepStatus(
  index: number,
  activeStepIndex: number,
  phase: GenerationPhase
): "completed" | "active" | "upcoming" | "failed" {
  if (phase === "done") return "completed";
  if (phase === "failed" && index === activeStepIndex) return "failed";
  if (index < activeStepIndex) return "completed";
  if (index === activeStepIndex) return "active";
  return "upcoming";
}

function getActiveDescription({
  t,
  phase,
  totalPages,
  completedPages,
  activePages,
  fallback,
}: {
  t: GenerationTranslator;
  phase: GenerationPhase;
  totalPages: number;
  completedPages: number;
  activePages: number;
  fallback?: string;
}): string | undefined {
  if (phase === "writing") return t("steps.writing.description");
  if (phase === "illustrating" && totalPages > 0) {
    return activePages > 0
      ? t("pageProgress.withActive", {
          completed: completedPages,
          total: totalPages,
          active: activePages,
        })
      : t("pageProgress.completedOnly", {
          completed: completedPages,
          total: totalPages,
        });
  }
  if (phase === "finishing") return t("steps.finishing.description");
  return fallback;
}
