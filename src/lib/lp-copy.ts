export type Locale = "ja" | "en";

export type PlanFixed = {
  id: "light" | "standard" | "premium";
  name: string;
  pages: number;
  price: number;
  tag: string;
  featured?: boolean;
};

export type HowStep = { n: string; t: string; d: string };
export type DemoTurn = { q: string; a: string };
export type Testimonial = {
  name: string;
  role: string;
  color: string;
  txt: string;
  book: string;
};
export type Stat = { n: string; l: string };
export type Comment = { who: string; when: string; txt: string };
export type FaqItem = { q: string; a: string };

export type LPCopy = {
  locale: Locale;
  nav: {
    howItWorks: string;
    plans: string;
    samples: string;
    faq: string;
    start: string;
  };
  hero: {
    pill: string;
    once: string;
    h1: [string, string];
    sub: string;
    ctaPrimary: string;
    ctaSecondary: string;
    microcopy: string;
  };
  how: {
    eyebrow: string;
    title: string;
    steps: HowStep[];
  };
  demo: {
    eyebrow: string;
    title: string;
    sub: string;
    starter: string;
    placeholder: string;
    send: string;
    turns: DemoTurn[];
    progress: string;
  };
  plans: {
    eyebrow: string;
    title: string;
    sub: string;
    fixed: PlanFixed[];
    customLabel: string;
    customDesc: string;
    pagesLabel: string;
    includes: string;
    bullets: string[];
    cta: string;
  };
  styles: {
    eyebrow: string;
    title: string;
    items: string[];
    blurb: string;
  };
  share: {
    eyebrow: string;
    title: string;
    sub: string;
    reactions: { like: string; comment: string };
    comments: Comment[];
    input: string;
  };
  faq: {
    eyebrow: string;
    title: string;
    items: FaqItem[];
  };
  foot: { tag: string; legal: string };
  testimonials: {
    eyebrow: string;
    title: string;
    items: Testimonial[];
    stats: Stat[];
  };
  shelf: {
    eyebrow: string;
    title: string;
    sub: string;
    stamp: string;
  };
  cta: {
    h2a: string;
    h2b: string;
    sub: string;
  };
};

export const LP_COPY: Record<Locale, LPCopy> = {
  ja: {
    locale: "ja",
    nav: {
      howItWorks: "つくりかた",
      plans: "料金",
      samples: "見本",
      faq: "よくある質問",
      start: "本棚をつくる",
    },
    hero: {
      pill: "同窓会・再会の思い出を、絵本に。",
      once: "あの頃は、そして今は",
      h1: ["みんなの人生を、", "一冊の絵本にする。"],
      sub: "久しぶりの再会前に、あの日の仲間の今を知る。",
      ctaPrimary: "本棚をつくる（無料）",
      ctaSecondary: "見本を読む",
      microcopy: "幹事は本棚を、参加者は自分の絵本を。アカウント登録なし。",
    },
    how: {
      eyebrow: "つくりかた",
      title: "3ステップでできあがり",
      steps: [
        {
          n: "01",
          t: "本棚をつくる",
          d: "幹事が本棚名を入力し、参加URLを配るだけ。アカウント登録はいりません。",
        },
        {
          n: "02",
          t: "AIがインタビュー",
          d: "3〜10ターンのやさしい問いかけに、思い出を話すように答えるだけ。",
        },
        {
          n: "03",
          t: "絵本になる",
          d: "Geminiが本文とイラストを生成。決済後すぐ読めて、共有リンクで仲間にも届きます。",
        },
      ],
    },
    demo: {
      eyebrow: "AIインタビュー",
      title: "話すように、近況を集める",
      sub: "3〜10ターンの対話。1回の回答は最大500文字。むずかしくありません。",
      starter: "もう一度はじめから",
      placeholder: "おもいだしたことを、自由に書いてください…",
      send: "送る",
      turns: [
        {
          q: "こんにちは。久しぶり！卒業してから、どんな人生を歩んできた？",
          a: "高校出てから一度は東京に出たんだけど、5年前に地元に帰ってきたよ。",
        },
        {
          q: "そうなんだ。東京ではどんな日々だった？",
          a: "出版社で編集の仕事してた。終電で帰る毎日だったなあ。",
        },
        {
          q: "へえ、忙しそう。地元に戻ったきっかけは？",
          a: "父が体を壊して。実家のパン屋を継ぐことにしたの。",
        },
        {
          q: "今はそのパン屋さん？",
          a: "うん、朝4時起き。最近やっと自分のレシピが出せるようになった。",
        },
        {
          q: "わあ、いいね。当時の自分が見たら、なんて言うかな？",
          a: "",
        },
      ],
      progress: "ターン {n}/{total}",
    },
    plans: {
      eyebrow: "料金プラン",
      title: "ページ数で選ぶ",
      sub: "決済はStripe。アカウント不要、メールアドレスだけで完了します。",
      fixed: [
        { id: "light", name: "ライト", pages: 4, price: 300, tag: "気軽に1冊" },
        {
          id: "standard",
          name: "スタンダード",
          pages: 6,
          price: 500,
          tag: "いちばん人気",
          featured: true,
        },
        {
          id: "premium",
          name: "プレミアム",
          pages: 10,
          price: 980,
          tag: "じっくり1冊",
        },
      ],
      customLabel: "カスタム",
      customDesc: "11〜30ページで自由に。300円 + 80円 × ページ数",
      pagesLabel: "ページ",
      includes: "ふくまれるもの",
      bullets: [
        "本文 + イラスト生成",
        "30日有効の共有リンク",
        "いいね・コメント機能",
        "再生成（再決済）にも対応",
      ],
      cta: "このプランで作る",
    },
    styles: {
      eyebrow: "イラストスタイル",
      title: "12のタッチから選べる",
      blurb:
        "あなたの思い出のトーンに合わせて、12のタッチから選べます。同じ物語でも、絵が変わると、別の記憶になる。",
      items: [
        "水彩",
        "絵本風",
        "昭和レトロ",
        "浮世絵",
        "マンガ",
        "油絵",
        "鉛筆",
        "ドット絵",
        "アニメ",
        "水墨画",
        "クレヨン",
        "ポップアート",
      ],
    },
    share: {
      eyebrow: "共有・コメント",
      title: "あの日の仲間と、もう一度読む",
      sub: "公開リンクは30日間。いいねとコメント、AIモデレーション付き。",
      reactions: { like: "いいね", comment: "コメント" },
      comments: [
        {
          who: "ユキ",
          when: "2分前",
          txt: "屋上の倉庫、すっかり忘れてた…！絵もそっくり。",
        },
        {
          who: "ナオ",
          when: "12分前",
          txt: "あの犬、結局おばあちゃんの家にもらわれたんだよね。なつかしい。",
        },
        {
          who: "ミカ",
          when: "1時間前",
          txt: "文化祭のジャージ姿でだいたい合ってる気がする",
        },
      ],
      input: "コメントを書く…",
    },
    faq: {
      eyebrow: "よくある質問",
      title: "もうすこし知りたい方へ",
      items: [
        {
          q: "アカウント登録は必要ですか？",
          a: "いりません。所有者の証はブラウザのCookieで保持されます。",
        },
        {
          q: "共有リンクはいつまで有効ですか？",
          a: "発行から30日間です。期限後は再発行も可能です。",
        },
        {
          q: "コメントの誹謗中傷が心配です。",
          a: "GeminiでAIモデレーションを行います。所有者は削除も可能です。",
        },
        {
          q: "支払い方法は？",
          a: "Stripeでカード決済。メールアドレスのみで完結します。",
        },
      ],
    },
    foot: {
      tag: "思い出を、一冊に。",
      legal: "プライバシー · 特定商取引法 · 利用規約 · サポート",
    },
    testimonials: {
      eyebrow: "お客様の声",
      title: "1,284冊の思い出が、もう書かれています",
      items: [
        {
          name: "高橋 さやかさん",
          role: "幹事 · 同窓会(35期)",
          color: "var(--accent)",
          txt: "20年ぶりの同窓会で配ったら、その場でみんな泣き出して、二次会まで絵本まわし読みでした。あの夜の空気ごと残せた感じ。",
          book: "中学3年の修学旅行",
        },
        {
          name: "森田 ひろきさん",
          role: "祖父の米寿祝い",
          color: "var(--leaf)",
          txt: "祖父が孫に話していた戦後の話を、孫のひとりひとりが絵本にして贈りました。「文字だけより、ぐっとくる」と祖父。",
          book: "おじいちゃんと電車",
        },
        {
          name: "中村 みなみさん",
          role: "結婚式の余興",
          color: "var(--gold)",
          txt: "新郎新婦の出会いの話をAIインタビューで聞きとって、披露宴で読み聞かせ。スピーチより印象に残ったかも。",
          book: "1月の図書館で",
        },
        {
          name: "Sarah K.さん",
          role: "Reunion · 2003 class",
          color: "var(--accent-2)",
          txt: "海外の同級生にも英語版で配れたのがよかった。同じ思い出を二つの言語で持てるのって、ちょっと不思議で楽しい。",
          book: "Tokyo, that summer",
        },
      ],
      stats: [
        { n: "1,284", l: "つくられた絵本" },
        { n: "32,180", l: "集まった思い出" },
        { n: "4.8★", l: "平均評価" },
      ],
    },
    shelf: {
      eyebrow: "共有本棚",
      title: "皆の人生が1冊ずつ、本棚に並んでいく。",
      sub: "工房で生まれた絵本は「みんなの絵本」に。クラスごとの本棚にも並びます。みんなが書いた1冊は、誰かの本棚にも届く。",
      stamp: "1998年 3年同期会 · 65冊",
    },
    cta: {
      h2a: "もういちど、",
      h2b: "あの日をひらく。",
      sub: "今日のあなたが、あの日のあなたに、贈れる絵本。3〜5分のインタビューから始まります。",
    },
  },
  en: {
    locale: "en",
    nav: {
      howItWorks: "How it works",
      plans: "Plans",
      samples: "Samples",
      faq: "FAQ",
      start: "Create a shelf",
    },
    hero: {
      pill: "Turn reunions into picture books.",
      once: "Once upon a time",
      h1: ["Once upon a time,", "we were here together."],
      sub:
        "An AI gently interviews you, Gemini writes and illustrates the book. Share with a 30-day link and read it together — like that day, all over again.",
      ctaPrimary: "Create a shelf — free",
      ctaSecondary: "Read a sample",
      microcopy: "Organizers make the shelf. Guests make their own book. No sign-up.",
    },
    how: {
      eyebrow: "How it works",
      title: "Three steps, one book",
      steps: [
        {
          n: "01",
          t: "Make a shelf",
          d:
            "An organizer names the shelf and shares the invite URL. No account needed.",
        },
        {
          n: "02",
          t: "Let the AI interview",
          d:
            "Three to ten gentle turns. Up to 500 characters per answer — like a conversation.",
        },
        {
          n: "03",
          t: "Become a book",
          d:
            "Gemini drafts the text and illustrations. Read right after checkout; share with friends.",
        },
      ],
    },
    demo: {
      eyebrow: "AI interview",
      title: "Collected like a conversation",
      sub: "3 to 10 turns of dialogue, up to 500 characters each. No pressure.",
      starter: "Start over",
      placeholder: "Write whatever you remember…",
      send: "Send",
      turns: [
        {
          q: "Hey, long time! How's life been since graduation?",
          a: "I lived in Tokyo for a stretch, then moved back home five years ago.",
        },
        {
          q: "Oh wow. What were the Tokyo days like?",
          a: "I was an editor at a publishing house. Last train home every night.",
        },
        {
          q: "Sounds intense. What pulled you back?",
          a: "My dad got sick. I took over the family bakery.",
        },
        {
          q: "And that's what you do now?",
          a:
            "Yep — 4am starts. I'm finally putting my own recipes on the shelf.",
        },
        {
          q: "Lovely. What would your high-school self say if she saw you now?",
          a: "",
        },
      ],
      progress: "Turn {n}/{total}",
    },
    plans: {
      eyebrow: "Pricing",
      title: "Pick by page count",
      sub: "Pay with Stripe. No account — just an email address.",
      fixed: [
        { id: "light", name: "Light", pages: 4, price: 300, tag: "A quick one" },
        {
          id: "standard",
          name: "Standard",
          pages: 6,
          price: 500,
          tag: "Most loved",
          featured: true,
        },
        {
          id: "premium",
          name: "Premium",
          pages: 10,
          price: 980,
          tag: "Take your time",
        },
      ],
      customLabel: "Custom",
      customDesc: "11–30 pages, your call. ¥300 + ¥80 × pages.",
      pagesLabel: "Pages",
      includes: "What's inside",
      bullets: [
        "Text + illustration generation",
        "30-day shareable link",
        "Likes & comments",
        "Pay again to regenerate",
      ],
      cta: "Build with this plan",
    },
    styles: {
      eyebrow: "Illustration styles",
      title: "Twelve different touches",
      blurb:
        "Pick from twelve illustration styles to match the mood. The same story changes color, depending on which brush you reach for.",
      items: [
        "Watercolor",
        "Storybook",
        "Showa retro",
        "Ukiyo-e",
        "Manga",
        "Oil paint",
        "Pencil",
        "Pixel",
        "Anime",
        "Sumi-e",
        "Crayon",
        "Pop art",
      ],
    },
    share: {
      eyebrow: "Share & comment",
      title: "Read it again — with the friends who lived it",
      sub: "Public links last 30 days. Likes and comments, AI-moderated.",
      reactions: { like: "Like", comment: "Comment" },
      comments: [
        {
          who: "Yuki",
          when: "2m ago",
          txt: "I'd completely forgotten the storage shed… and the drawing is spot on.",
        },
        {
          who: "Nao",
          when: "12m ago",
          txt: "Wasn't that dog adopted by your grandma? Such a sweet memory.",
        },
        {
          who: "Mika",
          when: "1h ago",
          txt: "Pretty sure we were all wearing that ugly track jacket",
        },
      ],
      input: "Add a comment…",
    },
    faq: {
      eyebrow: "FAQ",
      title: "A little more, if you'd like",
      items: [
        {
          q: "Do I need an account?",
          a: "Nope. Ownership is kept in your browser via a secure cookie.",
        },
        {
          q: "How long are shared links valid?",
          a: "Thirty days from issue. You can reissue any time.",
        },
        {
          q: "What about mean comments?",
          a: "Gemini moderates submissions, and owners can delete any comment.",
        },
        {
          q: "How do I pay?",
          a: "Stripe checkout. Just your email — no account needed.",
        },
      ],
    },
    foot: {
      tag: "Memories, bound together.",
      legal: "Privacy · Terms · Commerce law · Support",
    },
    testimonials: {
      eyebrow: "Stories",
      title: "1,284 memory-books already written",
      items: [
        {
          name: "Sayaka T.",
          role: "Organizer · class of '04 reunion",
          color: "var(--accent)",
          txt:
            "We handed them out at our 20-year reunion and people just stopped — sat there reading. The whole night felt different.",
          book: "Field trip, 3rd year",
        },
        {
          name: "Hiroki M.",
          role: "Grandfather's 88th",
          color: "var(--leaf)",
          txt:
            "Each grandkid interviewed grandpa about his postwar years and made a book. \"More moving than just words,\" he said.",
          book: "Grandpa and the train",
        },
        {
          name: "Minami N.",
          role: "Wedding reception",
          color: "var(--gold)",
          txt:
            "We turned the bride & groom's first-meeting story into a picture book and read it aloud. More memorable than the speech.",
          book: "That January, the library",
        },
        {
          name: "Sarah K.",
          role: "Reunion · 2003 class",
          color: "var(--accent-2)",
          txt:
            "The English version meant we could share with friends abroad too. Holding the same memory in two languages is strangely fun.",
          book: "Tokyo, that summer",
        },
      ],
      stats: [
        { n: "1,284", l: "books written" },
        { n: "32,180", l: "memories collected" },
        { n: "4.8★", l: "average rating" },
      ],
    },
    shelf: {
      eyebrow: "Shared shelf",
      title: "One by one, the books fill the shelf.",
      sub:
        "Each book leaves the workshop and lands on \"Everyone's Books.\" Then it joins its class shelf, too. One book reaches many shelves.",
      stamp: "1998 reunion · 65 books",
    },
    cta: {
      h2a: "Open it",
      h2b: " all over again.",
      sub:
        "A picture book that today-you can send to past-you. Begins with a 3–5 minute conversation.",
    },
  },
};

export const SAMPLE_PAGES_JA = [
  {
    kind: "cover" as const,
    title: "屋上のしばいぬ",
    subtitle: "1998年・秋の文化祭",
    author: "ユキ・ナオ・ミカ",
  },
  {
    kind: "spread" as const,
    lTxt:
      "もう何年も前のこと。学校の文化祭はじまりの朝、屋上の倉庫のうしろから、ちいさな鳴き声がきこえてきた。",
    rIllo: "茶色の柴犬と倉庫",
  },
  {
    kind: "spread" as const,
    lIllo: "ふたりの女の子・屋上",
    rTxt:
      "そっとのぞくと、首にきいろのバンダナを巻いた茶色のしばいぬが、ぶるぶるふるえていた。「だれの犬だろう」と、ふたりは顔を見あわせた。",
  },
  {
    kind: "spread" as const,
    lTxt:
      "ミカが家から持ってきたパンを、しばいぬはこわごわ食べた。ユキは自分のジャージで犬の背中をくるんでやった。",
    rIllo: "パンとジャージ",
  },
  {
    kind: "spread" as const,
    lIllo: "校内放送のスピーカー",
    rTxt:
      "「迷子の犬をあずかっています」と、ナオが放送室から呼びかけた。文化祭のざわめきの中、その声だけがすこし、ふるえていた。",
  },
  {
    kind: "spread" as const,
    lTxt:
      "夕方、犬を引きとりにきたのは、ユキのおばあちゃんだった。きいろのバンダナは、おばあちゃんがあげたものだったのだ。",
    rIllo: "おばあちゃんと犬・夕焼け",
  },
  {
    kind: "back" as const,
    title: "おしまい",
    line: "あの日のしばいぬは、今もまだ、おばあちゃんの家にいる。",
  },
];

export const SAMPLE_PAGES_EN = [
  {
    kind: "cover" as const,
    title: "The Rooftop Shiba",
    subtitle: "Autumn 1998, School Festival",
    author: "Yuki, Nao, Mika",
  },
  {
    kind: "spread" as const,
    lTxt:
      "Long ago, on the morning the school festival began, a small whimper came from behind the rooftop storage shed.",
    rIllo: "Brown shiba & shed",
  },
  {
    kind: "spread" as const,
    lIllo: "Two girls on rooftop",
    rTxt:
      "We peeked in. A brown shiba with a yellow bandana around its neck was shivering. \"Whose dog is this?\" we whispered to each other.",
  },
  {
    kind: "spread" as const,
    lTxt:
      "Mika offered the bread she'd brought from home. The shiba ate it nervously. Yuki wrapped her track jacket around its back.",
    rIllo: "Bread & jacket",
  },
  {
    kind: "spread" as const,
    lIllo: "School PA speaker",
    rTxt:
      "\"We have a lost dog at the rooftop,\" Nao announced from the broadcast room. In the festival's hum, her voice trembled, just a little.",
  },
  {
    kind: "spread" as const,
    lTxt:
      "By evening, it was Yuki's grandmother who came to pick the dog up. The yellow bandana — it turned out — had been her gift.",
    rIllo: "Grandma & dog · sunset",
  },
  {
    kind: "back" as const,
    title: "The End",
    line: "That same shiba still lives at Yuki's grandmother's house.",
  },
];

export type BookPage =
  | { kind: "cover"; title: string; subtitle: string; author: string }
  | { kind: "spread"; lTxt?: string; lIllo?: string; rTxt?: string; rIllo?: string }
  | { kind: "back"; title: string; line: string };

export function getSamplePages(locale: Locale): BookPage[] {
  return locale === "en" ? SAMPLE_PAGES_EN : SAMPLE_PAGES_JA;
}
