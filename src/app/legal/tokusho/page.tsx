import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "特定商取引法に基づく表記 — おもいでえほん",
  description: "特定商取引法に基づく表記",
};

const rows: Array<{ label: string; value: string }> = [
  { label: "販売事業者", value: "（準備中：運営事業者名）" },
  { label: "運営責任者", value: "（準備中：責任者氏名）" },
  { label: "所在地", value: "請求があった場合、遅滞なく開示いたします。" },
  { label: "連絡先", value: "お問合せフォームよりご連絡ください。" },
  { label: "販売価格", value: "ライト 300円（4ページ）/ スタンダード 500円（6ページ）/ プレミアム 980円（10ページ）/ カスタム 300円＋80円×ページ数（11〜30ページ）（すべて税込）" },
  { label: "商品代金以外の必要料金", value: "インターネット接続料、通信料はお客様負担となります。" },
  { label: "お支払方法", value: "クレジットカード決済（Stripe）" },
  { label: "お支払時期", value: "ご注文時に決済いたします。" },
  { label: "商品の引渡時期", value: "決済完了後、絵本生成が完了次第（通常2〜5分程度）。" },
  {
    label: "返品・キャンセル",
    value:
      "デジタル商品のため、生成完了後の返品・キャンセルは承っておりません。生成に失敗した場合は再生成または返金で対応いたします。",
  },
  { label: "動作環境", value: "最新のChrome / Safari / Edge / Firefox。モバイル対応。" },
];

export default function TokushoPage() {
  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.2em] text-[#707072]">LEGAL</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#111111]">
          特定商取引法に基づく表記
        </h1>
        <p className="text-sm text-[#707072]">
          本ページは準備中です。実際の公開時には事業者情報を記載いたします。
        </p>
      </header>
      <dl className="divide-y divide-[#E5E5E5] rounded-2xl border border-[#E5E5E5] bg-white">
        {rows.map((row) => (
          <div key={row.label} className="grid gap-2 p-4 sm:grid-cols-[160px_1fr]">
            <dt className="text-sm font-medium text-[#111111]">{row.label}</dt>
            <dd className="text-sm text-[#4A4A5A]">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm">
        <a href="/" className="text-[#707072] underline hover:text-[#111111]">
          ← トップに戻る
        </a>
      </p>
    </section>
  );
}
