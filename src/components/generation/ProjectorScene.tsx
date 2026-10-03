import { useTranslations } from "next-intl";
import type {
  GenerationPageStatus,
  GenerationPhase,
} from "@/lib/generationStatus";
import "./projector.css";

type Props = {
  phase: GenerationPhase;
  pages?: GenerationPageStatus[];
  totalPages?: number;
  completedPages?: number;
};

export type FrameState = "completed" | "generating" | "failed" | "pending";

const EMPTY_FRAME_COUNT = 6;
const COUNTDOWN_DIGITS = [5, 4, 3, 2, 1] as const;
const DUST_MOTES = 5;

/**
 * 待機中の「8mm映写」演出。読み上げる情報は GenerationBookStage の
 * ステップとメーターが持っているので、ここは丸ごと aria-hidden にする。
 */
export default function ProjectorScene({
  phase,
  pages = [],
  totalPages = 0,
  completedPages = 0,
}: Props) {
  const frames = toFrameStates(pages, phase);

  return (
    <div
      className={`projector projector--${phase}`}
      aria-hidden="true"
      data-testid="projector-scene"
    >
      <div className="projector__beam">
        {Array.from({ length: DUST_MOTES }, (_, i) => (
          <span
            key={i}
            className="projector__mote"
            style={{ ["--i" as string]: i }}
          />
        ))}
      </div>

      <ProjectorMachine />

      <div className="projector__screen">
        <ScreenContent
          phase={phase}
          pages={pages}
          totalPages={totalPages}
          completedPages={completedPages}
        />
        <span className="projector__grain" />
        <span className="projector__scratch" />
      </div>

      <ol className="projector__film">
        {frames.map((state, i) => (
          <li
            key={i}
            className={`projector__frame projector__frame--${state}`}
            data-state={state}
          />
        ))}
      </ol>
    </div>
  );
}

function ScreenContent({
  phase,
  pages,
  totalPages,
  completedPages,
}: {
  phase: GenerationPhase;
  pages: GenerationPageStatus[];
  totalPages: number;
  completedPages: number;
}) {
  const t = useTranslations("generation.projector");

  if (phase === "writing") {
    return (
      <div className="projector__leader" data-testid="projector-countdown">
        <span className="projector__sweep" />
        {COUNTDOWN_DIGITS.map((digit, i) => (
          <span
            key={digit}
            className="projector__digit"
            data-digit={digit}
            style={{ ["--i" as string]: i }}
          >
            {digit}
          </span>
        ))}
      </div>
    );
  }

  if (phase === "illustrating") {
    const page = getDrawingPage(pages);
    return (
      <IntertitleCard
        heading={t("illustratingTitle")}
        body={
          page === null
            ? t("illustratingGeneric")
            : t("illustratingCard", { page })
        }
        note={
          totalPages > 0
            ? t("illustratingCount", {
                completed: completedPages,
                total: totalPages,
              })
            : undefined
        }
      />
    );
  }

  if (phase === "finishing") {
    return (
      <IntertitleCard
        heading={t("finishingTitle")}
        body={t("finishingCard")}
      />
    );
  }

  if (phase === "done") {
    return <IntertitleCard body={t("doneCard")} variant="done" />;
  }

  return <IntertitleCard body={t("failedCard")} variant="failed" />;
}

function IntertitleCard({
  heading,
  body,
  note,
  variant,
}: {
  heading?: string;
  body: string;
  note?: string;
  variant?: "done" | "failed";
}) {
  return (
    <div
      className={`projector__card${variant ? ` projector__card--${variant}` : ""}`}
      data-testid="projector-card"
    >
      {heading && <p className="projector__card-heading">{heading}</p>}
      <p className="projector__card-body">{body}</p>
      {note && <p className="projector__card-note">{note}</p>}
    </div>
  );
}

function ProjectorMachine() {
  return (
    <svg
      className="projector__machine"
      viewBox="0 0 120 100"
      focusable="false"
    >
      <g className="projector__reel projector__reel--back">
        <circle cx="34" cy="28" r="22" />
        <circle cx="34" cy="18" r="5" className="projector__reel-hole" />
        <circle cx="25.3" cy="33" r="5" className="projector__reel-hole" />
        <circle cx="42.7" cy="33" r="5" className="projector__reel-hole" />
        <circle cx="34" cy="28" r="3" className="projector__reel-hub" />
      </g>
      <g className="projector__reel projector__reel--front">
        <circle cx="78" cy="30" r="18" />
        <circle cx="78" cy="22" r="4" className="projector__reel-hole" />
        <circle cx="71" cy="34" r="4" className="projector__reel-hole" />
        <circle cx="85" cy="34" r="4" className="projector__reel-hole" />
        <circle cx="78" cy="30" r="2.5" className="projector__reel-hub" />
      </g>
      <rect className="projector__body" x="14" y="50" width="86" height="36" rx="6" />
      <rect className="projector__lens" x="100" y="60" width="16" height="14" rx="3" />
      <rect className="projector__leg" x="24" y="86" width="8" height="12" />
      <rect className="projector__leg" x="82" y="86" width="8" height="12" />
    </svg>
  );
}

export function toFrameStates(
  pages: GenerationPageStatus[],
  phase?: GenerationPhase
): FrameState[] {
  if (pages.length === 0) {
    // チェックアウト直後の「上映開始」ではページ情報がないので、全コマ埋めて見せる
    const state: FrameState = phase === "done" ? "completed" : "pending";
    return Array.from({ length: EMPTY_FRAME_COUNT }, () => state);
  }
  return sortByPageIndex(pages).map((page) => toFrameState(page.imageStatus));
}

function sortByPageIndex(pages: GenerationPageStatus[]): GenerationPageStatus[] {
  return [...pages].sort((a, b) => a.pageIndex - b.pageIndex);
}

function toFrameState(imageStatus: string): FrameState {
  if (
    imageStatus === "completed" ||
    imageStatus === "generating" ||
    imageStatus === "failed"
  ) {
    return imageStatus;
  }
  return "pending";
}

/**
 * いま描いているページ（1始まり）。ページは順不同に仕上がるので、完成数ではなく
 * 状態から選ぶ: 作成中の最初のページ → 未着手の最初のページ → なければ null。
 */
export function getDrawingPage(pages: GenerationPageStatus[]): number | null {
  const sorted = sortByPageIndex(pages);
  const next =
    sorted.find((page) => toFrameState(page.imageStatus) === "generating") ??
    sorted.find((page) => toFrameState(page.imageStatus) === "pending");
  if (!next) return null;
  return sorted.indexOf(next) + 1;
}
