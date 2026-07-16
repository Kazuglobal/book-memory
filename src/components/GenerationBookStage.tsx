import Image from "next/image";
import type { CSSProperties } from "react";
import type {
  GenerationPageStatus,
  GenerationPhase,
} from "@/lib/generationStatus";

type Props = {
  phase: GenerationPhase;
  progressPercent: number;
  totalPages?: number;
  completedPages?: number;
  failedPages?: number;
  activePages?: number;
  pages?: GenerationPageStatus[];
  title?: string;
  description?: string;
  estimatedRemainingLabel?: string;
};

const PHASE_LABELS: Record<GenerationPhase, string> = {
  writing: "お話を組み立てています",
  illustrating: "ページに絵を描いています",
  finishing: "絵本を仕上げています",
  done: "絵本ができあがりました",
  failed: "生成に失敗しました",
};

const STEPS = [
  {
    phase: "writing" as const,
    label: "お話を組み立てる",
    description: "回答を読み、物語にしています",
  },
  {
    phase: "illustrating" as const,
    label: "ページに絵を描く",
    description: "ページごとに絵を描いています",
  },
  {
    phase: "finishing" as const,
    label: "絵本を仕上げる",
    description: "ページをそろえて仕上げています",
  },
] as const;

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
}: Props) {
  const safeProgress = Math.max(0, Math.min(100, progressPercent));
  const activeStepIndex = getActiveStepIndex(phase);
  const isTerminal = phase === "done" || phase === "failed";
  const style = {
    "--generation-progress": `${safeProgress}%`,
  } as CSSProperties;

  return (
    <section
      className={`generation-workshop generation-workshop--${phase}`}
      aria-live="polite"
      style={style}
    >
      <header className="generation-workshop__header">
        <h1>
          {phase === "done"
            ? "絵本ができあがりました"
            : phase === "failed"
              ? "絵本の生成に失敗しました"
              : "ただいま、絵本を制作中です"}
        </h1>
        <p className="generation-workshop__estimate">
          {formatEstimatedRemainingLabel(estimatedRemainingLabel)}
        </p>
      </header>

      <div className="generation-workshop__visual">
        <Image
          src="/generated/generation-open-book-transparent.png"
          width={1536}
          height={1024}
          sizes="(max-width: 640px) 92vw, 560px"
          alt="ページをめくりながら制作中の絵本"
          priority
        />
      </div>

      <ol className="generation-workshop__steps" aria-label="絵本ができるまで">
        {STEPS.map((step, index) => {
          const status = getStepStatus(index, activeStepIndex, phase);
          const activeDescription = getActiveDescription({
            phase,
            totalPages,
            completedPages,
            activePages,
            fallback: description,
          });

          return (
            <li
              key={step.phase}
              className={`generation-workshop__step generation-workshop__step--${status}`}
              aria-current={status === "active" ? "step" : undefined}
            >
              <span className="generation-workshop__step-marker" aria-hidden="true" />
              <div>
                <h2>{step.label}</h2>
                {status === "active" && !isTerminal && (
                  <p>{activeDescription ?? step.description}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="generation-workshop__meter" aria-label="生成進捗">
        <div
          className="generation-workshop__meter-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={safeProgress}
          aria-label={`生成進捗 ${safeProgress}%`}
        >
          <div className="generation-workshop__meter-fill" />
        </div>
        <div className="generation-workshop__meter-row">
          <span>{safeProgress}%</span>
          <span>{title ?? PHASE_LABELS[phase]}</span>
        </div>
        {failedPages > 0 && phase !== "failed" && (
          <p className="generation-workshop__page-note">
            {failedPages}ページの画像を再確認しています
          </p>
        )}
      </div>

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
        <p>この画面で進み具合を確認できます</p>
        <p>完成すると、自動で絵本を表示します</p>
      </div>
    </section>
  );
}

function formatEstimatedRemainingLabel(label?: string): string {
  if (!label) return "進み具合を確認しています";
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
  phase,
  totalPages,
  completedPages,
  activePages,
  fallback,
}: {
  phase: GenerationPhase;
  totalPages: number;
  completedPages: number;
  activePages: number;
  fallback?: string;
}): string | undefined {
  if (phase === "writing") return "回答を読み、物語にしています";
  if (phase === "illustrating" && totalPages > 0) {
    return `${completedPages}/${totalPages}ページ完成${activePages > 0 ? `・${activePages}ページ作成中` : ""}`;
  }
  if (phase === "finishing") return "ページをそろえて仕上げています";
  return fallback;
}
