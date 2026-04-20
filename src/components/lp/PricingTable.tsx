import { CUSTOM_PLAN_CONFIG, calculateCustomPriceYen } from "@/lib/constants";
import type { CheckoutPlan } from "@/lib/constants";

type PlanDisplay = {
  key: CheckoutPlan;
  label: string;
  priceLabel: string;
  pageLabel: string;
  description: string;
  highlights: string[];
  recommended?: boolean;
  cta: string;
};

const minCustomPrice = calculateCustomPriceYen(CUSTOM_PLAN_CONFIG.minPages);
const maxCustomPrice = calculateCustomPriceYen(CUSTOM_PLAN_CONFIG.maxPages);

const PLANS: PlanDisplay[] = [
  {
    key: "light",
    label: "ライト",
    priceLabel: "¥300",
    pageLabel: "4ページ仕上げ",
    description: "まずは1冊だけ。思い出の一場面を小さく残したい方に。",
    highlights: [
      "生成ページ 4ページ",
      "ナレーション付き",
      "共有URL 30日間有効",
    ],
    cta: "ライトで作る",
  },
  {
    key: "standard",
    label: "スタンダード",
    priceLabel: "¥500",
    pageLabel: "6ページ仕上げ",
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
  {
    key: "premium",
    label: "プレミアム",
    priceLabel: "¥980",
    pageLabel: "10ページ仕上げ",
    description: "大切な節目に。厚みのある一冊として残したい方に。",
    highlights: [
      "生成ページ 10ページ",
      "ナレーション付き",
      "共有URL 30日間有効",
      "再生成リトライ優先",
    ],
    cta: "プレミアムで作る",
  },
  {
    key: "custom",
    label: "カスタム",
    priceLabel: `¥${minCustomPrice.toLocaleString("ja-JP")}〜¥${maxCustomPrice.toLocaleString("ja-JP")}`,
    pageLabel: `${CUSTOM_PLAN_CONFIG.minPages}〜${CUSTOM_PLAN_CONFIG.maxPages}ページ自由設定`,
    description: "ページ数を自由に選択。思い出の量に合わせてぴったりの一冊に。",
    highlights: [
      `${CUSTOM_PLAN_CONFIG.minPages}〜${CUSTOM_PLAN_CONFIG.maxPages}ページ自由設定`,
      "ナレーション付き",
      "共有URL 30日間有効",
      `¥${CUSTOM_PLAN_CONFIG.basePriceYen}+¥${CUSTOM_PLAN_CONFIG.perPagePriceYen}/ページ`,
    ],
    cta: "カスタムで作る",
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
          <header className="lp-pricing__head">
            <p className="lp-pricing__label">{plan.label}</p>
            <p className="lp-pricing__price">
              <span className="lp-pricing__yen" />
              {plan.priceLabel}
              <span className="lp-pricing__tax">（税込）</span>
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
