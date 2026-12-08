// Shared content for the 特定商取引法 (Legal Disclosure / tokusho) page.
//
// The long-form legal copy deliberately lives here as locale-keyed TSX rather
// than in the next-intl catalogs: the Japanese text is a legal document whose
// bytes must not drift through catalog formatting, and both variants read the
// same env-backed disclosure data from appConfig. Route files pick the
// variant: /legal and /legal/tokusho mount locale="ja", /en/legal and
// /en/legal/tokusho mount locale="en".

import { getLegalDisclosure } from "@/lib/appConfig";
import type { SupportedLocale } from "@/lib/i18n";

function TokushoJa() {
  // This is a Server Component, so it can safely read non-public env-backed config.
  const legalDisclosure = getLegalDisclosure();

  return (
    <div className="py-8 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-sumi mb-6">
        特定商取引法に基づく表記
      </h1>

      <div className="flex flex-col gap-4 text-base text-charcoal">
        {legalDisclosure.discloseOnRequest ? (
          <section>
            <h2 className="font-bold text-lg mb-2">販売業者の氏名・住所・電話番号</h2>
            <p>ご請求があった場合、購入のお申し込み前に確認できるよう、遅滞なく電子メールで開示します。</p>
          </section>
        ) : (
          <>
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
          </>
        )}

        <section>
          <h2 className="font-bold text-lg mb-2">連絡先</h2>
          {legalDisclosure.discloseOnRequest ? (
            <a className="underline" href={`mailto:${legalDisclosure.contactEmail}`}>{legalDisclosure.contactEmail}</a>
          ) : <p>{legalDisclosure.contactEmail}</p>}
          {!legalDisclosure.discloseOnRequest && legalDisclosure.phoneNote ? (
            <p className="text-sm text-sumi-light mt-1">
              {legalDisclosure.phoneNote}
            </p>
          ) : null}
        </section>

        <section>
          <h2 className="font-bold text-lg mb-2">販売価格</h2>
          <ul className="list-disc pl-5">
            <li>無料お試し（2ページ）: 0円</li>
            <li>ライトプラン（6ページ）: 680円（税込）</li>
            <li>スタンダードプラン（10ページ）: 980円（税込）</li>
            <li>プレミアムプラン（16ページ）: 1,480円（税込）</li>
            <li>カスタムプラン（17〜30ページ）: 200円 ＋ 80円×ページ数（税込）</li>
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
            ただし、決済後に絵本の生成が完了しなかった場合（一部のページの挿絵が生成できなかった場合を含みます）、または当社の責に帰すべき重複請求が確認された場合は、全額返金いたします。挿絵の一部が生成できなかった場合も、生成済みの絵本はそのままお読みいただけます。
            返金の反映時期はカード会社・決済事業者の処理により数日かかる場合があります。
          </p>
        </section>
      </div>
    </div>
  );
}

function TokushoEn() {
  const legal = getLegalDisclosure();

  return (
    <article className="mx-auto max-w-3xl space-y-8 py-10">
      <div className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#707072]">
          Legal
        </p>
        <h1 className="text-3xl font-black text-[#111111]">Legal Disclosure</h1>
        <p className="text-sm leading-7 text-[#52616d]">
          This page provides operator and transaction information for Omoidana.
          Japanese legal disclosures remain authoritative for transactions in Japan.
        </p>
      </div>

      <dl className="grid gap-4 rounded-lg border border-[#e5e5e5] bg-white p-6">
        {legal.discloseOnRequest ? (
          <div>
            <dt className="text-sm font-bold text-[#707072]">Seller name, address and telephone number</dt>
            <dd className="text-base text-[#111111]">We will disclose these details promptly by email upon request, in time for you to review them before placing an order.</dd>
          </div>
        ) : (
          <>
            <div>
              <dt className="text-sm font-bold text-[#707072]">Seller</dt>
              <dd className="text-base text-[#111111]">{legal.sellerName}</dd>
            </div>
            <div>
              <dt className="text-sm font-bold text-[#707072]">Operator</dt>
              <dd className="text-base text-[#111111]">{legal.operatorName}</dd>
            </div>
            <div>
              <dt className="text-sm font-bold text-[#707072]">Address</dt>
              <dd className="text-base text-[#111111]">
                {legal.address}
                {legal.addressNote ? (
                  <span className="block text-sm text-[#707072]">{legal.addressNote}</span>
                ) : null}
              </dd>
            </div>
          </>
        )}
        <div>
          <dt className="text-sm font-bold text-[#707072]">Contact</dt>
          <dd className="text-base text-[#111111]">
            <a href={`mailto:${legal.contactEmail}`} className="underline">
              {legal.contactEmail}
            </a>
            {!legal.discloseOnRequest && legal.phoneNote ? (
              <span className="block text-sm text-[#707072]">{legal.phoneNote}</span>
            ) : null}
          </dd>
        </div>
      </dl>

      <section className="space-y-4">
        <h2 className="text-xl font-black text-[#111111]">Transaction Terms</h2>
        <div className="grid gap-4 rounded-lg border border-[#e5e5e5] bg-white p-6">
          <div>
            <h3 className="text-sm font-bold text-[#707072]">Prices</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-7 text-[#111111]">
              <li>Free mini-book, 2 pages: JPY 0</li>
              <li>Light plan, 6 pages: JPY 680, tax included</li>
              <li>Standard plan, 10 pages: JPY 980, tax included</li>
              <li>Premium plan, 16 pages: JPY 1,480, tax included</li>
              <li>Custom plan, 17 to 30 pages: JPY 200 plus JPY 80 per page, tax included</li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#707072]">Payment Method</h3>
            <p className="text-sm leading-7 text-[#111111]">
              Credit card payments are processed by Stripe.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#707072]">Delivery Timing</h3>
            <p className="text-sm leading-7 text-[#111111]">
              The digital picture book is generated and made available within a few minutes after payment is completed.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#707072]">Refunds and Cancellations</h3>
            <p className="text-sm leading-7 text-[#111111]">
              Because this service provides generated digital content, refunds are not available after generation is completed.
              A full refund will be issued if paid book generation is not completed (including when the illustration for any page could not be generated; the book that was generated remains readable) or if we confirm a duplicate charge caused by our service.
              Refund posting time depends on the card issuer and payment provider.
            </p>
          </div>
        </div>
      </section>
    </article>
  );
}

export function TokushoContent({ locale }: { locale: SupportedLocale }) {
  return locale === "en" ? <TokushoEn /> : <TokushoJa />;
}
