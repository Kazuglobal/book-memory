import { getTranslations } from "next-intl/server";

const STEP_KEYS = ["interview", "style", "plan", "done"] as const;

interface Props {
  /** 1-based index of the current step */
  current: 1 | 2 | 3 | 4;
}

/**
 * Compact funnel progress shown on style-select / plan-select so the user
 * always knows where they are between the interview and checkout.
 */
export default async function FunnelSteps({ current }: Props) {
  const t = await getTranslations("funnel");

  return (
    <ol
      className="funnel-steps"
      aria-label={t("progressLabel", { current, total: STEP_KEYS.length })}
    >
      {STEP_KEYS.map((key, i) => {
        const step = i + 1;
        const state = step < current ? "done" : step === current ? "current" : "todo";
        return (
          <li
            key={key}
            className={`funnel-steps__item funnel-steps__item--${state}`}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="funnel-steps__dot" aria-hidden>
              {state === "done" ? (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                step
              )}
            </span>
            <span className="funnel-steps__label">{t(`steps.${key}`)}</span>
            {step < STEP_KEYS.length && <span className="funnel-steps__line" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
