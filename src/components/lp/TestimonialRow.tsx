type Testimonial = {
  scenario: string;
  role: string;
  quote: string;
};

const SCENARIOS: Testimonial[] = [
  {
    scenario: "シナリオ 01",
    role: "30年ぶりの高校同窓会 幹事 Kさん",
    quote:
      "名簿を配るだけでは読まれないと思っていました。URLを送るだけで一人ひとりの絵本が集まり、当日の会話の糸口がすでにある状態で会場入りできました。",
  },
  {
    scenario: "シナリオ 02",
    role: "大学ゼミ再会会 参加者 Mさん",
    quote:
      "近況を長文で書くのは気が重かったのですが、5つの質問に答えるだけで自分の人生が絵本になって驚きました。他の同期の絵本も読みやすく、会う前に気持ちが温まりました。",
  },
  {
    scenario: "シナリオ 03",
    role: "中学同期会 幹事 Tさん",
    quote:
      "その日だけで終わらず、同期の本棚として残るのがうれしい。次の再会まで「そういえばあの話の続きを」と話しかけやすくなりました。",
  },
];

export default function TestimonialRow() {
  return (
    <div className="lp-voices">
      {SCENARIOS.map((t) => (
        <figure key={t.scenario} className="lp-voice">
          <figcaption className="lp-voice__head">
            <p className="lp-voice__scenario">{t.scenario}</p>
            <p className="lp-voice__role">{t.role}</p>
          </figcaption>
          <blockquote className="lp-voice__quote">{t.quote}</blockquote>
        </figure>
      ))}
      <p className="lp-voices__note">
        ※ 上記は同窓会幹事・参加者のご利用シーンを想定したイメージです。実際の体験談ではありません。
      </p>
    </div>
  );
}
