// Shared content for the terms of service, as locale-keyed TSX (see
// tokushoContent.tsx for why this long-form copy stays out of the next-intl
// catalogs). /legal/terms mounts locale="ja", /en/legal/terms mounts "en".
// The Japanese text is authoritative; the English page says so.

import { getLegalDisclosure } from "@/lib/appConfig";
import type { SupportedLocale } from "@/lib/i18n";
import { localizedPathname } from "@/lib/localeResolution";

type Clause = { heading: string; paragraphs: string[]; items?: string[] };

export const TERMS_LAST_UPDATED = {
  ja: "2026年9月25日",
  en: "September 25, 2026",
};

function buildJaClauses(sellerName: string): Clause[] {
  return [
    {
      heading: "第1条（適用）",
      paragraphs: [
        `この利用規約（以下「本規約」）は、${sellerName}（以下「当社」）が提供する「おもいだな」（以下「本サービス」）の利用条件を定めるものです。本サービスを利用する方（以下「利用者」）は、本規約およびプライバシーポリシーに同意したうえで本サービスを利用するものとします。`,
      ],
    },
    {
      heading: "第2条（利用資格）",
      paragraphs: [
        "本サービスは18歳以上の方のみ利用できます。18歳未満の方は、保護者の同意の有無にかかわらず利用できません。",
        "当社は、利用者が18歳未満であることが判明した場合、その利用者による本サービスの利用を停止できます。",
      ],
    },
    {
      heading: "第3条（本サービスの内容）",
      paragraphs: [
        "本サービスは、利用者がインタビューに回答した内容をもとに、生成AIが文章とイラストを作成し、デジタルの絵本として提供するサービスです。本棚への掲載、共有ページでの公開、いいね・コメントの機能を含みます。",
        "絵本の文章・イラストは生成AIによって自動で作成されます。内容、表現、人物の描写が、入力した内容や利用者の期待と一致しない場合があります。",
      ],
    },
    {
      heading: "第4条（会員登録を行わない利用と管理権限）",
      paragraphs: [
        "本サービスは会員登録を行いません。絵本・インタビュー・本棚の管理権限は、作成に使ったブラウザに保存される情報（Cookie）で確認します。",
        "ブラウザの変更やCookieの削除などで管理画面を開けなくなった場合は、購入時のメールアドレスを使った復旧手続をご利用ください。これ以外の方法では、管理権限を回復できない場合があります。",
      ],
    },
    {
      heading: "第5条（料金と支払い）",
      paragraphs: [
        "料金、支払方法、提供時期、返金の条件は、特定商取引法に基づく表記に定めるとおりとします。絵本の生成が完了しなかった場合（一部のページの挿絵が生成できなかった場合を含みます）は、全額を返金します。この場合も、生成済みの絵本はそのままお読みいただけます。なお、同じお支払い元で短期間に一部の挿絵の未生成が繰り返された場合など、自動での返金を保留し、内容を確認したうえで対応することがあります。支払いは決済代行会社（Stripe）を通じて行います。",
      ],
    },
    {
      heading: "第6条（入力内容と他の人の情報）",
      paragraphs: [
        "利用者は、入力・投稿する内容について、必要な権利を持っているか、権利者の許諾を得ているものとします。",
        "思い出には他の人が登場することがあります。他の人の氏名や私生活に関する事実を入力・公開するときは、その人の名誉やプライバシーを傷つけないよう配慮してください。",
      ],
    },
    {
      heading: "第7条（禁止事項）",
      paragraphs: [
        "利用者は、本サービスの利用にあたり、次の行為をしてはなりません。",
      ],
      items: [
        "法令または公序良俗に違反する行為",
        "他の人の名誉を傷つけ、侮辱し、またはプライバシーを侵害する行為",
        "差別、脅迫、嫌がらせにあたる内容を入力・投稿する行為",
        "他の人の著作権、肖像権その他の権利を侵害する行為",
        "他の人になりすます行為",
        "過度に性的・暴力的な内容を生成させ、または投稿する行為",
        "不正アクセス、過度なアクセス、生成機能の不正な利用など、本サービスの運営を妨げる行為",
        "本サービスで知った他の人の情報を、本人の同意なく本サービスの外で利用する行為",
        "その他、当社が不適切と合理的に判断する行為",
      ],
    },
    {
      heading: "第8条（投稿の削除・公開の停止）",
      paragraphs: [
        "当社は、絵本、コメントその他の投稿が第7条に当たると判断した場合、または第三者から権利侵害の申し出を受け相当の理由があると判断した場合、事前に通知することなく、コメントの削除、絵本・本棚の非公開化その他必要な措置をとることができます。",
      ],
    },
    {
      heading: "第9条（生成された絵本の権利と利用）",
      paragraphs: [
        "本サービスで生成された絵本（文章・イラスト）について当社に権利が生じる場合、当社はその権利を利用者に対して主張せず、利用者は生成された絵本を自由に利用できます。ただし、生成AIの性質上、生成物に著作権その他の権利が生じること、および生成物が第三者の権利を侵害しないことを、当社は保証しません。",
        "当社は、生成された絵本を、利用者の設定に従って本サービス内（マイライブラリ、本棚、共有ページなど）に表示するために利用するほか、本サービスの提供・保守、不正の防止、法令への対応その他プライバシーポリシーに定める目的の範囲でのみ取り扱います。広告・宣伝に利用者の同意なく利用することはありません。",
        "本サービスのロゴ、画面デザイン、プログラムなど、本サービスそのものに関する権利は当社または正当な権利者に帰属します。",
      ],
    },
    {
      heading: "第10条（サービスの変更・中断・終了）",
      paragraphs: [
        "当社は、保守、障害、外部サービス（生成AI・決済・クラウド基盤など）の停止その他やむを得ない事由があるときは、本サービスの全部または一部を中断できます。",
        "当社が本サービスを終了するときは、原則として終了日の30日前までに本サービス上で告知します。",
      ],
    },
    {
      heading: "第11条（責任の範囲）",
      paragraphs: [
        "当社は、生成された絵本の内容の正確性、有用性、特定の目的への適合性を保証しません。",
        "利用者同士、または利用者と第三者との間で生じた紛争は、当事者の間で解決するものとし、当社の責めに帰すべき事由による場合を除き、当社は責任を負いません。",
        "当社が利用者に損害賠償責任を負う場合、当社に故意または重大な過失があるときを除き、その額は、損害の原因となった取引で利用者が当社に支払った金額を上限とします。ただし、その取引で利用者が支払いをしていない場合には、この上限は適用しません。",
      ],
    },
    {
      heading: "第12条（規約の変更）",
      paragraphs: [
        "当社は、民法の定めに従い本規約を変更できます。変更するときは、変更後の内容と効力が生じる日を、効力が生じる日より前に本サービス上で告知します。",
      ],
    },
    {
      heading: "第13条（準拠法・管轄裁判所）",
      paragraphs: [
        "本規約は日本法に従って解釈します。本サービスに関して紛争が生じたときは、千葉地方裁判所を第一審の専属的合意管轄裁判所とします。ただし、消費者である利用者が、法令に基づき自らの住所地を管轄する裁判所に訴えを提起し、または訴えを提起されることを妨げません。",
      ],
    },
  ];
}

function buildEnClauses(sellerName: string): Clause[] {
  return [
    {
      heading: "1. Scope",
      paragraphs: [
        `These Terms of Service set out the conditions for using Omoidana (the "Service") provided by ${sellerName} ("we"). By using the Service you agree to these Terms and our Privacy Policy.`,
      ],
    },
    {
      heading: "2. Eligibility",
      paragraphs: [
        "The Service is available only to people aged 18 or over. People under 18 may not use it, even with a guardian's consent.",
        "If we learn that a user is under 18, we may stop that user's use of the Service.",
      ],
    },
    {
      heading: "3. What the Service does",
      paragraphs: [
        "Based on your interview answers, generative AI writes text and draws illustrations to create a digital picture book. The Service includes shelves, public share pages, likes, and comments.",
        "Books are created automatically by generative AI. Their content, wording, and depictions of people may not match what you entered or expected.",
      ],
    },
    {
      heading: "4. No accounts; management access",
      paragraphs: [
        "The Service has no user accounts. Management access to books, interviews, and shelves is confirmed by information (cookies) stored in the browser used to create them.",
        "If you can no longer open the management screens, for example after changing browsers or clearing cookies, use the recovery procedure with the email address used for purchase. Access may not be recoverable in any other way.",
      ],
    },
    {
      heading: "5. Fees and payment",
      paragraphs: [
        "Prices, payment methods, delivery timing, and refund conditions are as stated in our Legal Disclosure. If generation is not completed (including when the illustration for any page could not be generated), we refund the full amount, and the book that was generated remains readable. If illustrations repeatedly fail to generate for the same payer in a short period, we may hold the automatic refund and respond after reviewing the case. Payments are processed by Stripe.",
      ],
    },
    {
      heading: "6. Your input and other people's information",
      paragraphs: [
        "You confirm that you hold the necessary rights to what you enter or post, or have permission from the rights holder.",
        "Memories often involve other people. When you enter or publish other people's names or facts about their private lives, take care not to harm their reputation or privacy.",
      ],
    },
    {
      heading: "7. Prohibited conduct",
      paragraphs: ["When using the Service, you must not:"],
      items: [
        "break the law or act against public order and morals",
        "defame, insult, or invade the privacy of others",
        "enter or post discriminatory, threatening, or harassing content",
        "infringe copyright, portrait rights, or other rights of others",
        "impersonate another person",
        "generate or post excessively sexual or violent content",
        "interfere with the Service, including unauthorized access, excessive requests, or misuse of generation features",
        "use other people's information learned through the Service outside it without their consent",
        "engage in any other conduct we reasonably judge inappropriate",
      ],
    },
    {
      heading: "8. Removal and unpublishing",
      paragraphs: [
        "If we judge that a book, comment, or other post falls under section 7, or we receive a rights-infringement claim from a third party and judge it to have reasonable grounds, we may delete comments, make books or shelves private, or take other necessary measures without prior notice.",
      ],
    },
    {
      heading: "9. Rights in generated books",
      paragraphs: [
        "To the extent any rights in generated books (text and illustrations) arise for us, we will not assert them against you, and you may use your generated books freely. Because of the nature of generative AI, we do not guarantee that generated content is protected by copyright or other rights, or that it does not infringe third-party rights.",
        "We use generated books to display them within the Service (My library, shelves, share pages, and so on) according to your settings, and otherwise handle them only to provide and maintain the Service, prevent abuse, comply with the law, and for the other purposes stated in our Privacy Policy. We do not use them for advertising or promotion without your consent.",
        "Rights in the Service itself, such as its logo, screen designs, and software, belong to us or their rightful owners.",
      ],
    },
    {
      heading: "10. Changes, interruption, and termination",
      paragraphs: [
        "We may interrupt all or part of the Service for maintenance, failures, outages of external services (generative AI, payments, cloud infrastructure), or other unavoidable reasons.",
        "If we end the Service, we will in principle announce it on the Service at least 30 days before the end date.",
      ],
    },
    {
      heading: "11. Limitation of liability",
      paragraphs: [
        "We do not guarantee the accuracy, usefulness, or fitness for a particular purpose of generated books.",
        "Disputes between users, or between users and third parties, are to be resolved between the parties, and we are not liable for them unless they arise from causes attributable to us.",
        "Where we are liable for damages, except in cases of intent or gross negligence on our part, the amount is capped at what you paid us for the transaction that caused the damage. This cap does not apply where you made no payment for that transaction.",
      ],
    },
    {
      heading: "12. Changes to these Terms",
      paragraphs: [
        "We may change these Terms in accordance with the Civil Code of Japan. Before a change takes effect, we will announce the new content and its effective date on the Service.",
      ],
    },
    {
      heading: "13. Governing law and jurisdiction",
      paragraphs: [
        "These Terms are governed by the laws of Japan. The Chiba District Court has exclusive jurisdiction as the court of first instance for any dispute relating to the Service. This does not prevent a user who is a consumer from suing, or being sued, in the court for their place of residence where the law allows it.",
      ],
    },
  ];
}

function ClauseList({ clauses }: { clauses: Clause[] }) {
  return (
    <div className="space-y-5">
      {clauses.map((clause) => (
        <article key={clause.heading} className="space-y-2">
          <h2 className="text-lg font-semibold text-[#111111]">
            {clause.heading}
          </h2>
          {clause.paragraphs.map((paragraph) => (
            <p key={paragraph} className="text-sm leading-7 text-[#4A4A5A]">
              {paragraph}
            </p>
          ))}
          {clause.items && (
            <ul className="list-disc space-y-1 pl-5 text-sm leading-7 text-[#4A4A5A]">
              {clause.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}

function TermsJa() {
  const legal = getLegalDisclosure();

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.2em] text-[#707072]">
          LEGAL
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#111111]">
          利用規約
        </h1>
        <p className="text-sm text-[#707072]">
          おもいだなを利用するときの約束ごとです。最終更新日:{" "}
          {TERMS_LAST_UPDATED.ja}
        </p>
      </header>
      <ClauseList clauses={buildJaClauses(legal.discloseOnRequest ? "本サービスの運営者" : legal.sellerName)} />
      <p className="text-sm">
        お問合せ先:{" "}
        <a
          href={`mailto:${legal.contactEmail}`}
          className="text-[#707072] underline hover:text-[#111111]"
        >
          {legal.contactEmail}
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

function TermsEn() {
  const legal = getLegalDisclosure();

  return (
    <article className="mx-auto max-w-3xl space-y-8 py-10">
      <div className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#707072]">
          Legal
        </p>
        <h1 className="text-3xl font-black text-[#111111]">Terms of Service</h1>
        <p className="text-sm leading-7 text-[#52616d]">
          Last updated: {TERMS_LAST_UPDATED.en}. This is a translation for
          convenience; the{" "}
          <a
            href={localizedPathname("/legal/terms", "ja")}
            className="underline"
          >
            Japanese Terms
          </a>{" "}
          prevail.
        </p>
      </div>
      <ClauseList clauses={buildEnClauses(legal.discloseOnRequest ? "the operator of Omoidana" : legal.sellerName)} />
      <p className="text-sm leading-7 text-[#3f4a52]">
        Contact:{" "}
        <a href={`mailto:${legal.contactEmail}`} className="underline">
          {legal.contactEmail}
        </a>
      </p>
    </article>
  );
}

export function TermsContent({ locale }: { locale: SupportedLocale }) {
  return locale === "en" ? <TermsEn /> : <TermsJa />;
}
