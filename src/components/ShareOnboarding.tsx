const STEPS = [
  {
    image: "/onboarding/onboarding-talk.png",
    step: "01",
    title: "思い出を、話す",
    body: "AIのやさしいインタビューに3〜10問答えるだけ。書く力はいりません。",
  },
  {
    image: "/onboarding/onboarding-book.png",
    step: "02",
    title: "絵本に、なる",
    body: "話した思い出から、本文とイラストの入った一冊をAIが仕立てます。",
  },
  {
    image: "/onboarding/onboarding-shelf.png",
    step: "03",
    title: "本棚に、あつまる",
    body: "共有リンクでいつでも読み返せて、仲間の本棚にも並べられます。",
  },
] as const;

/**
 * First-time-visitor explainer for the public share page. People usually land
 * here from a friend's link with zero context, so this answers "what is this
 * app, and what can I do here" right below the book.
 */
export default function ShareOnboarding() {
  return (
    <section className="share-onboarding" aria-labelledby="share-onboarding-title">
      <div className="share-onboarding__head">
        <p className="share-onboarding__eyebrow">おもいでえほんとは</p>
        <h2 id="share-onboarding-title" className="app-display">
          思い出を話すだけで、絵本になる。
        </h2>
        <p className="share-onboarding__lead">
          いま読んだ絵本も、本人がインタビューに答えて作った一冊です。あなたの思い出も、同じように残せます。
        </p>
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
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </li>
        ))}
      </ol>

      <div className="share-onboarding__cta">
        <a href="/" className="btn-accent">
          自分の思い出も絵本にしてみる
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
          </svg>
        </a>
        <p>3〜5分のインタビューから始まります</p>
      </div>
    </section>
  );
}
