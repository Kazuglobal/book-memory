// Shared content for the support page, as locale-keyed TSX (see
// src/app/legal/tokushoContent.tsx for why this copy stays out of the
// next-intl catalogs). Route files pick the variant: /support mounts
// locale="ja", /en/support mounts locale="en".

import { getSupportConfig } from "@/lib/appConfig";
import type { SupportedLocale } from "@/lib/i18n";

function SupportJa() {
  const support = getSupportConfig();

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.2em] text-[#707072]">SUPPORT</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#111111]">
          サポート
        </h1>
        <p className="text-sm leading-7 text-[#4A4A5A]">
          決済、返金、生成失敗、データ削除に関するお問い合わせはこちらからご連絡ください。
        </p>
      </header>

      <div className="space-y-5 rounded-lg border border-[#e5e5e5] bg-white p-6">
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#111111]">連絡先</h2>
          <p className="text-sm">
            <a
              href={`mailto:${support.contactEmail}`}
              className="inline-flex min-h-11 items-center text-[#707072] underline hover:text-[#111111]"
            >
              {support.contactEmail}
            </a>
          </p>
          <p className="text-sm leading-7 text-[#4A4A5A]">
            通常 {support.responseTargetHours} 時間以内の初回返信を目標に確認します。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#111111]">返金について</h2>
          <p className="text-sm leading-7 text-[#4A4A5A]">
            決済後に絵本の生成が完了しなかった場合（一部のページの挿絵が生成できなかった場合を含みます）、または当社の責に帰すべき重複請求が確認された場合は、全額返金いたします。
            返金の反映時期はカード会社・決済事業者の処理により数日かかる場合があります。
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-[#111111]">データ削除について</h2>
          <p className="text-sm leading-7 text-[#4A4A5A]">
            生成済み絵本、共有URL、入力内容の削除依頼は、対象のURLまたは決済時のメールアドレスを添えてご連絡ください。
          </p>
        </section>
      </div>
    </section>
  );
}

function SupportEn() {
  const support = getSupportConfig();

  return (
    <article className="mx-auto max-w-3xl space-y-8 py-10">
      <header className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#707072]">
          Support
        </p>
        <h1 className="text-3xl font-black text-[#111111]">Support</h1>
        <p className="text-sm leading-7 text-[#52616d]">
          Contact us about payments, refunds, generation failures, or data deletion.
        </p>
      </header>

      <div className="grid gap-5 rounded-lg border border-[#e5e5e5] bg-white p-6">
        <section>
          <h2 className="text-sm font-bold text-[#707072]">Contact</h2>
          <p className="mt-2 text-sm leading-7 text-[#111111]">
            <a href={`mailto:${support.contactEmail}`} className="inline-flex min-h-11 items-center underline">
              {support.contactEmail}
            </a>
          </p>
          <p className="text-sm leading-7 text-[#52616d]">
            We aim to send an initial response within {support.responseTargetHours} hours.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-bold text-[#707072]">Refunds</h2>
          <p className="mt-2 text-sm leading-7 text-[#111111]">
            A full refund will be issued if paid book generation is not completed (including when the illustration for any page could not be generated) or if we confirm a duplicate charge caused by our service.
            Refund posting time depends on the card issuer and payment provider.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-bold text-[#707072]">Data Deletion</h2>
          <p className="mt-2 text-sm leading-7 text-[#111111]">
            To request deletion of generated books, share URLs, or submitted content, include the related URL or checkout email address in your message.
          </p>
        </section>
      </div>
    </article>
  );
}

export function SupportContent({ locale }: { locale: SupportedLocale }) {
  return locale === "en" ? <SupportEn /> : <SupportJa />;
}
