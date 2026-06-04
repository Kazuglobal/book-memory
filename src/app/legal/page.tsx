import type { Metadata } from "next";
import { getLegalDisclosure } from "@/lib/appConfig";

export const metadata: Metadata = {
  title: "特定商取引法に基づく表記 — おもいでえほん",
  description: "おもいでえほんの販売事業者情報と取引条件",
};

export default function LegalPage() {
  // This is a Server Component, so it can safely read non-public env-backed config.
  const legalDisclosure = getLegalDisclosure();

  return (
    <div className="py-8 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-sumi mb-6">
        特定商取引法に基づく表記
      </h1>

      <div className="flex flex-col gap-4 text-base text-charcoal">
        <section>
          <h2 className="font-bold text-lg mb-2">販売業者</h2>
          <p>{legalDisclosure.sellerName}</p>
        </section>

        <section>
          <h2 className="font-bold text-lg mb-2">運営責任者</h2>
          <p>{legalDisclosure.operatorName}</p>
        </section>

        <section>
          <h2 className="font-bold text-lg mb-2">所在地</h2>
          <p>{legalDisclosure.address}</p>
          {legalDisclosure.addressNote ? (
            <p className="text-sm text-sumi-light mt-1">
              {legalDisclosure.addressNote}
            </p>
          ) : null}
        </section>

        <section>
          <h2 className="font-bold text-lg mb-2">連絡先</h2>
          <p>{legalDisclosure.contactEmail}</p>
          {legalDisclosure.phoneNote ? (
            <p className="text-sm text-sumi-light mt-1">
              {legalDisclosure.phoneNote}
            </p>
          ) : null}
        </section>

        <section>
          <h2 className="font-bold text-lg mb-2">販売価格</h2>
          <ul className="list-disc pl-5">
            <li>ライトプラン（4ページ）: 1,280円（税込）</li>
            <li>スタンダードプラン（6ページ）: 2,480円（税込）</li>
            <li>プレミアムプラン（12ページ）: 3,980円（税込）</li>
            <li>カスタムプラン（13〜40ページ）: 380円 ＋ 300円×ページ数（税込）</li>
          </ul>
        </section>

        <section>
          <h2 className="font-bold text-lg mb-2">支払方法</h2>
          <p>クレジットカード（Stripe経由）</p>
        </section>

        <section>
          <h2 className="font-bold text-lg mb-2">商品の引渡し時期</h2>
          <p>決済完了後、数分以内にデジタル絵本を生成・提供します。</p>
        </section>

        <section>
          <h2 className="font-bold text-lg mb-2">返品・キャンセル</h2>
          <p>
            デジタルコンテンツの性質上、生成完了後の返品はお受けできません。
            ただし、決済後に絵本生成が完了しなかった場合、または当社の責に帰すべき重複請求が確認された場合は、全額返金いたします。
            返金の反映時期はカード会社・決済事業者の処理により数日かかる場合があります。
          </p>
        </section>
      </div>
    </div>
  );
}
