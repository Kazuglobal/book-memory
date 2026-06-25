import type { Metadata } from "next";
import { getSupportConfig } from "@/lib/appConfig";

export const metadata: Metadata = {
  title: "サポート — おもいでえほん",
  description: "おもいでえほんのサポート窓口と返金・削除に関する連絡先",
};

export default function SupportPage() {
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
              className="text-[#707072] underline hover:text-[#111111]"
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
            決済後に絵本生成が完了しなかった場合、または当社の責に帰すべき重複請求が確認された場合は、全額返金いたします。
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
