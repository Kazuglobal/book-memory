import type { Metadata } from "next";
import { getLegalDisclosure } from "@/lib/appConfig";

export const metadata: Metadata = {
  title: "プライバシーポリシー — おもいでえほん",
  description: "個人情報の取扱いについて",
};

function buildSections(contactEmail: string): Array<{ heading: string; body: string }> {
  return [
  {
    heading: "1. 取得する情報",
    body: "同窓会の名前、本棚作成者の表示名、インタビューで入力いただく思い出の文章、決済に必要なクレジットカード情報（Stripe経由で直接処理されます）、絵本の再アクセス（復旧）やまとめ払いのご連絡に使うメールアドレス、共有ページに投稿されたコメント（表示名・本文）、および「いいね」の匿名識別子（ハッシュ化された値のみ保存します）を取得します。",
  },
  {
    heading: "2. 利用目的",
    body: "絵本の生成、本棚の表示、購入済み絵本の復旧のご案内、サービス向上のための分析、法令に基づく対応のために利用します。広告配信のための第三者提供は行いません。",
  },
  {
    heading: "3. 生成AIへの入力",
    body: "絵本の文章・イラスト生成にあたり、入力いただいた思い出テキストを Google Gemini API に送信します。また、共有ページに投稿されたコメントは、公開前の内容チェックのために同APIに送信されます。送信されたデータは Google のポリシーに従い処理されます。",
  },
  {
    heading: "4. 保存と削除",
    body: "生成された絵本は、作成者のマイライブラリから任意のタイミングで削除いただけます。共有URLに有効期限はありませんが、絵本本体の削除や共有設定のオフによりいつでも非公開にできます。",
  },
  {
    heading: "5. 第三者提供",
    body: "法令に基づく開示請求があった場合を除き、本人の同意なく第三者に個人情報を提供することはありません。",
  },
  {
    heading: "6. お問合せ",
    body: `個人情報の訂正・削除・開示のご要望は、メール（${contactEmail}）よりご連絡ください。`,
  },
  ];
}

export default function PrivacyPage() {
  const legalDisclosure = getLegalDisclosure();
  const sections = buildSections(legalDisclosure.contactEmail);

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.2em] text-[#707072]">LEGAL</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#111111]">
          プライバシーポリシー
        </h1>
        <p className="text-sm text-[#707072]">
          おもいでえほんにおける個人情報と生成データの取り扱い方針です。
        </p>
      </header>
      <div className="space-y-5">
        {sections.map((section) => (
          <article key={section.heading} className="space-y-2">
            <h2 className="text-lg font-semibold text-[#111111]">{section.heading}</h2>
            <p className="text-sm leading-7 text-[#4A4A5A]">{section.body}</p>
          </article>
        ))}
      </div>
      <p className="text-sm">
        お問合せ先:{" "}
        <a
          href={`mailto:${legalDisclosure.contactEmail}`}
          className="text-[#707072] underline hover:text-[#111111]"
        >
          {legalDisclosure.contactEmail}
        </a>
      </p>
      <p className="text-sm">
        <a href="/" className="text-[#707072] underline hover:text-[#111111]">
          ← トップに戻る
        </a>
      </p>
    </section>
  );
}
