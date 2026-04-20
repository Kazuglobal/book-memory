type FaqItem = { q: string; a: string };

const ITEMS: FaqItem[] = [
  {
    q: "本棚をつくるのにお金はかかりますか？",
    a: "本棚の作成と招待URLの発行は無料です。絵本の生成時に、1冊ごとにプラン料金（ライト300円・4ページ／スタンダード500円・6ページ／プレミアム980円・10ページ）がかかります。ページ数を自由に設定できるカスタムプラン（11〜30ページ、300円＋80円×ページ数）もご利用いただけます。",
  },
  {
    q: "参加者もアカウント登録が必要ですか？",
    a: "必要ありません。幹事から受け取ったURLを開き、5つの質問に答えるだけで絵本が作れます。ログインなしで参加できます。",
  },
  {
    q: "どのくらいの時間で絵本が完成しますか？",
    a: "インタビュー回答後、通常2〜5分ほどで全ページが生成されます。ページ数が多いプランは少し時間がかかることがあります。",
  },
  {
    q: "生成した絵本は誰でも見られますか？",
    a: "本棚内の絵本は本棚メンバーに共有されます。個別の共有URLも発行でき、URLを知っている人だけが閲覧可能です。共有URLは30日間有効です。",
  },
  {
    q: "絵本のイラストのタッチは選べますか？",
    a: "水彩画／絵本風／昭和レトロなど、複数のイラストスタイルから選んでいただけます。同じ本棚でも1冊ごとに別のスタイルで作成できます。",
  },
  {
    q: "途中で作り直したり削除したりできますか？",
    a: "生成前のインタビュー途中でしたらやり直せます。生成後の絵本はマイライブラリから削除できます。共有URLも個別に無効化可能です。",
  },
];

export default function Faq() {
  return (
    <div className="lp-faq">
      {ITEMS.map((item) => (
        <details key={item.q} className="lp-faq__item">
          <summary className="lp-faq__q">
            <span className="lp-faq__mark" aria-hidden>
              Q
            </span>
            <span>{item.q}</span>
          </summary>
          <div className="lp-faq__a">
            <span className="lp-faq__mark lp-faq__mark--a" aria-hidden>
              A
            </span>
            <p>{item.a}</p>
          </div>
        </details>
      ))}
    </div>
  );
}
