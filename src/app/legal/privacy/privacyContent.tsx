// Shared content for the privacy policy page, as locale-keyed TSX (see
// tokushoContent.tsx for why this long-form copy stays out of the next-intl
// catalogs). Route files pick the variant: /legal/privacy mounts locale="ja",
// /en/legal/privacy mounts locale="en".

import { getLegalDisclosure } from "@/lib/appConfig";
import type { SupportedLocale } from "@/lib/i18n";

function buildSections(contactEmail: string): Array<{ heading: string; body: string; profileNote?: string }> {
  return [
  {
    heading: "1. 取得する情報",
    body: "同窓会の名前、本棚作成者の表示名、インタビューで入力いただく思い出の文章、決済に必要なクレジットカード情報（Stripe経由で直接処理されます）、絵本の再アクセス（復旧）やまとめ払いのご連絡に使うメールアドレス、共有ページに投稿されたコメント（表示名・本文）、「いいね」の匿名識別子（ハッシュ化された値のみ保存します）を取得します。生成される挿絵や表紙には、入力内容をもとにご本人に似た人物が描かれる場合があります。また、絵本の作成者がページの挿絵や表紙を差し替えるためにアップロードした写真データ（位置情報等の付帯メタデータはブラウザおよびサーバー側で除去したうえで保存します）を取得します。自動化された不正利用を防ぐために Cloudflare, Inc.（米国）の Turnstile を利用します。プラン選択画面で無料ミニ絵本の欄が表示されると確認が始まり、IPアドレスやブラウザ・端末に関する情報が Cloudflare に送信されます。無料ミニ絵本の作成を申し込んだときは、当社のサーバーからも確認結果とIPアドレスを Cloudflare に送って照合します。同社での取り扱いは、同社のプライバシーポリシーをご確認ください。",
  },
  {
    heading: "2. 利用目的",
    body: "絵本の生成、本棚の表示、購入済み絵本の復旧のご案内、サービス向上のための分析、法令に基づく対応のために利用します。広告配信のための第三者提供は行いません。",
  },
  {
    heading: "3. 生成AIへの入力",
    profileNote: "絵本に任意で追加したプロフィール文とSNSのURLを保存します。絵本を公開するときや、公開中の絵本の内容を更新するときは、掲載内容の審査のために Google Gemini API に送信します。公開中は共有リンクを知っている人が閲覧できます。プロフィール欄を空にして保存すると削除できます。",
    body: "絵本の文章・イラスト生成にあたり、入力いただいた思い出テキストを Google Gemini API に送信します。また、共有ページに投稿されたコメントは公開前の内容チェックのために、作成者がアップロードした写真は公開・非公開の設定を問わず利用ルール違反の有無を確認する審査のために、いずれも同APIに送信されます。Gemini API は米国の Google LLC が提供するサービスで、当社は有料プランを利用しています。同プランの規約により、Google は送信内容を同社の製品改善に利用せず、利用ルール違反の検知・防止のためにのみ一定期間記録します。また Google は、データ処理者として同社のデータ処理補遺（Data Processing Addendum）に従って処理します。当社はこの契約に基づき、同社を個人情報保護法第28条の基準に適合する体制を整備している外国の事業者として取り扱っています。同社が講じる措置と米国の個人情報保護制度に関する情報は、ご請求に応じてお知らせします。",
  },
  {
    heading: "4. 保存と削除",
    body: "生成された絵本は、作成者のマイライブラリから任意のタイミングで削除いただけます。共有URLに有効期限はありませんが、絵本本体の削除や共有設定のオフによりいつでも非公開にできます。アップロードされた写真は、作成者が「AIの絵にもどす」操作を行ったとき、別の写真へ差し替えたとき、または絵本本体を削除したときに直ちに参照を解除して削除処理を行います。ストレージの一時的な障害等で即時削除に失敗した場合でも、アプリ上からは直ちに参照できなくなり、削除が完了するまで定期処理で自動的に再試行します。決済・まとめ払いに使われたメールアドレスは、会計記録のため購入から3年間保存したのち、自動的に消去します。Cookie は、絵本の所有確認や表示言語の保持など、サービスの提供に必要な機能のためにのみ使用し、広告や行動分析の目的では使用しません。",
  },
  {
    heading: "5. 第三者提供",
    body: "法令に基づく開示請求があった場合を除き、本人の同意なく第三者に個人情報を提供することはありません。なお、絵本の生成や決済などサービスの提供に必要な範囲で、業務を外部の事業者（生成AIについては「3. 生成AIへの入力」のとおり）に委託することがあります。",
  },
  {
    heading: "6. お問合せ",
    body: `個人情報の訂正・削除・開示のご要望は、メール（${contactEmail}）よりご連絡ください。`,
  },
  ];
}

function PrivacyJa() {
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
          おもいだなにおける個人情報と生成データの取り扱い方針です。
        </p>
      </header>
      <div className="space-y-5">
        {sections.map((section) => (
          <article key={section.heading} className="space-y-2">
            <h2 className="text-lg font-semibold text-[#111111]">{section.heading}</h2>
            <p className="text-sm leading-7 text-[#4A4A5A]">{section.body}</p>
            {section.profileNote && <p className="text-sm leading-7 text-[#4A4A5A]">{section.profileNote}</p>}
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
        <a href="/" className="inline-flex min-h-11 items-center text-[#707072] underline hover:text-[#111111]">
          ← トップに戻る
        </a>
      </p>
    </section>
  );
}

function PrivacyEn() {
  const legal = getLegalDisclosure();

  return (
    <article className="mx-auto max-w-3xl space-y-8 py-10">
      <div className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#707072]">
          Privacy
        </p>
        <h1 className="text-3xl font-black text-[#111111]">Privacy Policy</h1>
        <p className="text-sm leading-7 text-[#52616d]">
          Omoidana processes interview answers, generated book content,
          generated images (which may depict someone resembling you), photos you choose
          to upload to replace a book&apos;s cover or page illustrations
          (ancillary metadata such as location data is stripped before storage),
          contact information (including the email address used
          for purchased-book recovery and group payments), public comments posted
          on share pages (display name and body), hashed anonymous identifiers for
          likes, and payment-related identifiers only to provide the picture book
          service, support users, prevent abuse, and comply with legal
          obligations.
        </p>
        <p className="text-sm leading-7 text-[#52616d]">
          We use Turnstile by Cloudflare, Inc. (United States) to block
          automated abuse. The check starts as soon as the free mini-book section appears
          on the plan selection page, and sends your IP address and information
          about your browser and device to Cloudflare. When you ask for a free
          mini-book, our server also sends the check result and your IP address
          to Cloudflare to confirm it. See Cloudflare&apos;s privacy policy for
          how it handles them.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-black text-[#111111]">AI processing</h2>
        <p className="leading-8 text-[#3f4a52]">
          Interview answers and generation prompts may be sent to external AI
          providers (Google Gemini) to create questions, stories, and
          illustrations. Comments posted on share pages are also sent for
          pre-publication content moderation. Photos uploaded by book owners are
          also sent to Google Gemini for automated safety moderation before
          being stored, regardless of whether the book is currently shared
          publicly. The Gemini API is provided by
          Google LLC in the United States, and we use its paid tier. Under those
          terms, Google does not use submitted content to improve its products,
          logs it for a limited period solely to detect and prevent policy
          violations, and processes it as a data processor under its Data
          Processing Addendum. On request, we will provide information about the
          measures Google takes and about the personal information protection
          system in the United States. Do not submit secrets or information you
          do not want processed for book generation.
        </p>
        <p className="leading-8 text-[#3f4a52]">
          We store any profile text and social links you add to a book. Google Gemini
          checks this content when you publish the book or edit its published content.
          While sharing is on, anyone with the book link can see the profile. You can
          remove it by clearing the profile fields and saving.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-black text-[#111111]">Retention and cookies</h2>
        <p className="leading-8 text-[#3f4a52]">
          You can delete your books from My library at any time. Uploaded photos are
          unlinked and deleted when you revert to the AI illustration, replace
          them with another photo, or delete the book. If a temporary storage
          error prevents immediate deletion, the photo becomes inaccessible in
          the app immediately and is automatically retried in the background
          until deletion succeeds. Email addresses used
          for payments and group payments are kept for three years for
          bookkeeping and then erased automatically. Cookies are used only for
          functions needed to provide the service, such as confirming book
          ownership and remembering your language; they are not used for
          advertising or behavioral analytics.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-black text-[#111111]">Deletion requests</h2>
        <p className="leading-8 text-[#3f4a52]">
          To request deletion, correction, or access to your data, contact us at{" "}
          <a href={`mailto:${legal.contactEmail}`} className="underline">
            {legal.contactEmail}
          </a>
          .
        </p>
      </section>
    </article>
  );
}

export function PrivacyContent({ locale }: { locale: SupportedLocale }) {
  return locale === "en" ? <PrivacyEn /> : <PrivacyJa />;
}
