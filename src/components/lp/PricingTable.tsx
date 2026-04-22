import Image from "next/image";

type PlanDisplay = {
  key: "free" | "light" | "standard" | "premium";
  label: string;
  priceLabel: string;
  pageLabel: string;
  description: string;
  highlights: string[];
  recommended?: boolean;
  cta: string;
  image: string;
};

const PLANS: PlanDisplay[] = [
  {
    key: "free",
    label: "本棚作成は無料",
    priceLabel: "無料",
    pageLabel: "幹事向けセットアップ",
    description: "本棚の発行、招待URLの作成、参加者の集約までは無料で始められます。",
    highlights: ["本棚発行", "招待URL共有", "参加状況の確認"],
    cta: "無料で始める",
    image: "/lp/step-01.png",
  },
  {
    key: "light",
    label: "ライト",
    priceLabel: "4ページ / 300円",
    pageLabel: "短く気軽に残したい方向け",
    description: "まずは1冊だけ試したい人へ。ライトに思い出を残せる最小構成です。",
    highlights: ["4ページ構成", "質問はそのまま5つ", "スマホで完結"],
    cta: "ライトで作る",
    image: "/lp/showcase-watercolor.png",
  },
  {
    key: "standard",
    label: "スタンダード",
    priceLabel: "6ページ / 500円",
    pageLabel: "いちばん人気の定番プラン",
    description: "再会前に読み応えを出したいならこの形。近況も思い出もほどよくまとまります。",
    highlights: ["6ページ構成", "会話のきっかけを十分に", "同窓会におすすめ"],
    recommended: true,
    cta: "スタンダードで作る",
    image: "/lp/showcase-storybook.png",
  },
  {
    key: "premium",
    label: "プレミアム",
    priceLabel: "10ページ / 980円",
    pageLabel: "しっかり厚みを持たせたい方向け",
    description: "節目の再会や記念回に。ひとりの人生をより豊かに残せるボリュームです。",
    highlights: ["10ページ構成", "たっぷり読み応え", "節目の会に最適"],
    cta: "プレミアムで作る",
    image: "/lp/showcase-showa.png",
  },
];

export default function PricingTable() {
  return (
    <div className="lp-pricing">
      {PLANS.map((plan) => (
        <article
          key={plan.key}
          className={`lp-pricing__card${plan.recommended ? " lp-pricing__card--featured" : ""}`}
          data-plan={plan.key}
        >
          {plan.recommended ? (
            <span className="lp-pricing__badge">おすすめ</span>
          ) : null}
          <div className="lp-pricing__visual">
            <Image
              src={plan.image}
              alt=""
              width={360}
              height={240}
              className="lp-pricing__image"
              sizes="(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw"
            />
          </div>
          <header className="lp-pricing__head">
            <p className="lp-pricing__label">{plan.label}</p>
            <p className="lp-pricing__price">
              {plan.priceLabel}
            </p>
            <p className="lp-pricing__pages">{plan.pageLabel}</p>
          </header>
          <p className="lp-pricing__desc">{plan.description}</p>
          <ul className="lp-pricing__list">
            {plan.highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <a href="/shelf/new" className="lp-pricing__cta">
            {plan.cta}
          </a>
        </article>
      ))}
    </div>
  );
}
