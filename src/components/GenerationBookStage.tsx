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

const PHASE_DESCRIPTIONS: Record<GenerationPhase, string> = {
  writing: "本文とページ構成を作成しています。",
  illustrating: "1ページ目の画風を基準に、残りのページを描いています。",
  finishing: "ページをそろえて絵本として読める状態にしています。",
  done: "まもなく絵本を表示します。",
  failed: "生成処理を完了できませんでした。",
};

export default function GenerationBookStage({
  phase,
  progressPercent,
  totalPages = 0,
  completedPages = 0,
  failedPages = 0,
  activePages = 0,
  pages = [],
  title,
  description,
  estimatedRemainingLabel,
}: Props) {
  const safeProgress = Math.max(0, Math.min(100, progressPercent));
  const hasPageProgress = totalPages > 0;
  const style = {
    "--generation-progress": `${safeProgress}%`,
  } as CSSProperties;

  return (
    <section
      className={`generation-book-stage generation-book-stage--${phase}`}
      aria-live="polite"
      style={style}
    >
      <div className={`generation-book generation-book--${phase}`} aria-hidden="true">
        <div className="generation-book__shadow" />
        <div className="generation-book__cover">
          <div className="generation-book__cover-spine" />
          <div className="generation-book__cover-panel">
            <span className="generation-book__cover-line generation-book__cover-line--wide" />
            <span className="generation-book__cover-line" />
            <span className="generation-book__cover-mark" />
          </div>
        </div>
        <div className="generation-book__spread">
          <div className="generation-book__page generation-book__page--left">
            <span />
            <span />
            <span />
          </div>
          <div className="generation-book__gutter" />
          <div className="generation-book__page generation-book__page--right">
            <span />
            <span />
            <span />
          </div>
          <div className="generation-book__turning-page generation-book__turning-page--one" />
          <div className="generation-book__turning-page generation-book__turning-page--two" />
        </div>
      </div>

      <div className="generation-book-stage__copy">
        <p className="generation-book-stage__kicker">
          {estimatedRemainingLabel ?? "進捗を確認しています"}
        </p>
        <h1>{title ?? PHASE_LABELS[phase]}</h1>
        <p>{description ?? PHASE_DESCRIPTIONS[phase]}</p>
      </div>

      <div className="generation-book-stage__meter" aria-label="生成進捗">
        <div className="generation-book-stage__meter-track">
          <div className="generation-book-stage__meter-fill" />
        </div>
        <div className="generation-book-stage__meter-row">
          <span>{safeProgress}%</span>
          <span>
            {hasPageProgress
              ? `${completedPages}/${totalPages} ページ`
              : PHASE_LABELS[phase]}
          </span>
        </div>
      </div>

      {pages.length > 0 && (
        <div className="generation-book-stage__pages" aria-label="ページ別の生成状況">
          {pages.map((page) => (
            <span
              key={page.pageIndex}
              className={`generation-book-stage__page-dot generation-book-stage__page-dot--${page.imageStatus}`}
              title={`${page.pageIndex + 1}ページ目: ${page.imageStatus}`}
            >
              {page.pageIndex + 1}
            </span>
          ))}
        </div>
      )}

      {hasPageProgress && phase !== "done" && phase !== "failed" && (
        <div className="generation-book-stage__stats">
          <span>完了 {completedPages}</span>
          <span>作成中 {activePages}</span>
          {failedPages > 0 && <span>未生成 {failedPages}</span>}
        </div>
      )}
    </section>
  );
}
