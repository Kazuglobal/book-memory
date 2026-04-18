import { PRICING_PLANS } from "@/lib/constants";

type PlanKey = keyof typeof PRICING_PLANS;

const PLAN_ORDER: PlanKey[] = ["light", "standard", "premium"];

const PLAN_DETAILS: Record<
  PlanKey,
  {
    description: string;
    highlights: string[];
    recommended?: boolean;
    cta: string;
  }
> = {
  light: {
    description: "まずは1冊だけ。思い出の一場面を小さく残したい方に。",
    highlights: [
      "生成ページ 4ページ",
      "ナレーション付き",
      "共有URL 30日間有効",
    ],
    cta: "ライトで作る",
  },
  standard: {
    description: "同窓会幹事におすすめ。1人の人生をバランスよく一冊に。",
    highlights: [
      "生成ページ 6ページ",
      "ナレーション付き",
      "共有URL 30日間有効",
      "表紙カスタム可",
    ],
    recommended: true,
    cta: "スタンダードで作る",
  },
  premium: {
    description: "大切な節目に。厚みのある一冊として残したい方に。",
    highlights: [
      "生成ページ 10ページ",
      "ナレーション付き",
      "共有URL 30日間有効",
      "再生成リトライ優先",
    ],
    cta: "プレミアムで作る",
  },
};

export default function PricingTable() {
  return (
    <div className="lp-pricing">
      {PLAN_ORDER.map((key) => {
        const plan = PRICING_PLANS[key];
        const detail = PLAN_DETAILS[key];
        return (
          <article
            key={key}
            className={`lp-pricing__card${detail.recommended ? " lp-pricing__card--featured" : ""}`}
            data-plan={key}
          >
            {detail.recommended ? (
              <span className="lp-pricing__badge">おすすめ</span>
            ) : null}
            <header className="lp-pricing__head">
              <p className="lp-pricing__label">{plan.label}</p>
              <p className="lp-pricing__price">
                <span className="lp-pricing__yen">¥</span>
                {plan.priceYen.toLocaleString("ja-JP")}
                <span className="lp-pricing__tax">（税込）</span>
              </p>
              <p className="lp-pricing__pages">{plan.pages}ページ仕上げ</p>
            </header>
            <p className="lp-pricing__desc">{detail.description}</p>
            <ul className="lp-pricing__list">
              {detail.highlights.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <a href="/shelf/new" className="lp-pricing__cta">
              {detail.cta}
            </a>
          </article>
        );
      })}
    </div>
  );
}
