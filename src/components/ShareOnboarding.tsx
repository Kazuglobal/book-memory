import { useTranslations } from "next-intl";

const STEPS = [
  {
    image: "/onboarding/onboarding-talk.png",
    step: "01",
    key: "talk",
  },
  {
    image: "/onboarding/onboarding-book.png",
    step: "02",
    key: "become",
  },
  {
    image: "/onboarding/onboarding-shelf.png",
    step: "03",
    key: "shelf",
  },
] as const;

/**
 * First-time-visitor explainer for the public share page. People usually land
 * here from a friend's link with zero context, so this answers "what is this
 * app, and what can I do here" right below the book.
 */
export default function ShareOnboarding() {
  const t = useTranslations("share.onboarding");

  return (
    <section className="share-onboarding" aria-labelledby="share-onboarding-title">
      <div className="share-onboarding__head">
        <p className="share-onboarding__eyebrow">{t("eyebrow")}</p>
        <h2 id="share-onboarding-title" className="app-display">
          {t("heading")}
        </h2>
        <p className="share-onboarding__lead">{t("lead")}</p>
      </div>

      <ol className="share-onboarding__steps">
        {STEPS.map((step) => (
          <li key={step.step} className="share-onboarding__step">
            <div className="share-onboarding__image">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={step.image} alt="" loading="lazy" />
              <span className="share-onboarding__step-no app-display" aria-hidden>
                {step.step}
              </span>
            </div>
            <h3>{t(`steps.${step.key}.title`)}</h3>
            <p>{t(`steps.${step.key}.body`)}</p>
          </li>
        ))}
      </ol>

      <div className="share-onboarding__cta">
        <a href="/" className="btn-accent">
          {t("cta")}
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
          </svg>
        </a>
        <p>{t("ctaNote")}</p>
      </div>
    </section>
  );
}
