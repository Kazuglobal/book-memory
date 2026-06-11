// JP / EN copy for the omoide-ehon landing page (variant C · Storybook Shelf).
// Ported from the Claude Design handoff (storybook/project/components/i18n.js).

export type Locale = "ja" | "en";

export interface PlanFixed {
  id: string;
  name: string;
  pages: number;
  price: number;
  tag: string;
  featured?: boolean;
}

export interface DemoTurn {
  q: string;
  a: string;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface ShareComment {
  who: string;
  when: string;
  txt: string;
}

export interface TestimonialItem {
  name: string;
  role: string;
  color: string;
  txt: string;
  book: string;
}

export interface Copy {
  locale: Locale;
  nav: { howItWorks: string; plans: string; samples: string; faq: string; start: string };
  hero: {
    pill: string;
    h1A: [string, string];
    h1B: [string, string];
    h1C: [string, string];
    sub: string;
    ctaPrimary: string;
    ctaSecondary: string;
    microcopy: string;
  };
  how: { eyebrow: string; title: string; steps: { n: string; t: string; d: string }[] };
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
  styles: { eyebrow: string; title: string; items: string[] };
  progress: { eyebrow: string; title: string; sub: string; stages: string[] };
  share: {
    eyebrow: string;
    title: string;
    sub: string;
    reactions: { like: string; comment: string };
    comments: ShareComment[];
    input: string;
  };
  faq: { eyebrow: string; title: string; items: FaqItem[] };
  foot: { tag: string; legal: string };
  testimonials: {
    eyebrow: string;
    title: string;
    items: TestimonialItem[];
    stats: { n: string; l: string }[];
  };
}

export const OMOIDE_COPY: Record<Locale, Copy> = {
  ja: {
    locale: "ja",
    nav: { howItWorks: "つくりかた", plans: "料金", samples: "見本", faq: "よくある質問", start: "本棚をつくる" },
    hero: {
      pill: "同窓会・再会の思い出を、絵本に。",
      h1A: ["みんなの記憶を、", "一冊の絵本にする。"],
      h1B: ["話したこと、それは", "ぜんぶ絵本になる。"],
      h1C: ["みんなの人生を、", "一冊の絵本にする。"],
      sub: "久しぶりの再会前に、あの日の仲間の今を知る。",
      ctaPrimary: "本棚をつくる（無料）",
      ctaSecondary: "見本を読む",
      microcopy: "幹事は本棚を、参加者は自分の絵本を。アカウント登録なし。",
    },
    how: {
      eyebrow: "つくりかた",
      title: "3ステップでできあがり",
      steps: [
        { n: "01", t: "本棚をつくる", d: "幹事が本棚名を入力し、参加URLを配るだけ。アカウント登録はいりません。" },
        { n: "02", t: "AIがインタビュー", d: "3〜10ターンのやさしい問いかけに、思い出を話すように答えるだけ。" },
        { n: "03", t: "絵本になる", d: "AIが本文とイラストを生成。決済後すぐ読めて、共有リンクで仲間にも届きます。" },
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
        { q: "こんにちは。久しぶり！卒業してから、どんな人生を歩んできた？", a: "高校出てから一度は東京に出たんだけど、5年前に地元に帰ってきたよ。" },
        { q: "そうなんだ。東京ではどんな日々だった？", a: "出版社で編集の仕事してた。終電で帰る毎日だったなあ。" },
        { q: "へえ、忙しそう。地元に戻ったきっかけは？", a: "父が体を壊して。実家のパン屋を継ぐことにしたの。" },
        { q: "今はそのパン屋さん？", a: "うん、朝4時起き。最近やっと自分のレシピが出せるようになった。" },
        { q: "わあ、いいね。当時の自分が見たら、なんて言うかな？", a: "" },
      ],
      progress: "ターン {n}/{total}",
    },
    plans: {
      eyebrow: "料金プラン",
      title: "ページ数で選ぶ",
      sub: "決済はStripe。アカウント不要、メールアドレスだけで完了します。",
      fixed: [
        { id: "light", name: "ライト", pages: 4, price: 1280, tag: "気軽に1冊" },
        { id: "standard", name: "スタンダード", pages: 6, price: 2480, tag: "いちばん人気", featured: true },
        { id: "premium", name: "プレミアム", pages: 12, price: 3980, tag: "じっくり1冊" },
      ],
      customLabel: "カスタム",
      customDesc: "13〜30ページで自由に。380円 + 300円 × ページ数",
      pagesLabel: "ページ数",
      includes: "ふくまれるもの",
      bullets: ["本文 + イラスト生成", "共有リンク（無期限）", "いいね・コメント機能", "再生成（再決済）にも対応"],
      cta: "このプランで作る",
    },
    styles: {
      eyebrow: "イラストスタイル",
      title: "12のタッチから選べる",
      items: ["水彩", "絵本風", "昭和レトロ", "浮世絵", "マンガ", "油絵", "鉛筆", "ドット絵", "アニメ", "水墨画", "クレヨン", "ポップアート"],
    },
    progress: {
      eyebrow: "生成中",
      title: "絵本ができていきます",
      sub: "本文 → 下書き → 配色 → イラスト。完成までおよそ2〜4分。",
      stages: ["回答の要約", "本文の生成", "ページ割り", "イラスト下絵", "彩色と仕上げ"],
    },
    share: {
      eyebrow: "共有・コメント",
      title: "あの日の仲間と、もう一度読む",
      sub: "公開リンクは無期限。いいねとコメント、AIモデレーション付き。",
      reactions: { like: "いいね", comment: "コメント" },
      comments: [
        { who: "ユキ", when: "2分前", txt: "屋上の倉庫、すっかり忘れてた…！絵もそっくり。" },
        { who: "ナオ", when: "12分前", txt: "あの犬、結局おばあちゃんの家にもらわれたんだよね。なつかしい。" },
        { who: "ミカ", when: "1時間前", txt: "文化祭のジャージ姿でだいたい合ってる気がする🐕" },
      ],
      input: "コメントを書く…",
    },
    faq: {
      eyebrow: "よくある質問",
      title: "もうすこし知りたい方へ",
      items: [
        { q: "アカウント登録は必要ですか？", a: "いりません。所有者の証はブラウザのCookieで保持されます。" },
        { q: "共有リンクはいつまで有効ですか？", a: "期限はありません。いつでも見返せます。" },
        { q: "コメントの誹謗中傷が心配です。", a: "AIモデレーションを行います。所有者は削除も可能です。" },
        { q: "支払い方法は？", a: "Stripeでカード決済。メールアドレスのみで完結します。" },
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
        { name: "高橋 さやかさん", role: "幹事 · 同窓会(35期)", color: "var(--accent)", txt: "幹事として一番こわかったのは『誰が今どうしてるか分からない』気まずさ。でも届いた絵本で転職や引っ越し、家族のことまで先にわかって、当日は『え、それでどうなったの!?』ってその話で盛り上がりっぱなしでした。", book: "中学3年の修学旅行" },
        { name: "森田 ひろきさん", role: "10年ぶりの同窓会", color: "var(--leaf)", txt: "LINEだと聞きにくい近況も、絵本になってると素直に読めるんですよね。会場で『絵本見たよ、大変だったね』って自然に声をかけられて、空気が一気にあたたかくなりました。", book: "高校2年の文化祭" },
      ],
      stats: [
        { n: "1,284", l: "つくられた絵本" },
        { n: "32,180", l: "集まった思い出" },
        { n: "4.8★", l: "平均評価" },
      ],
    },
  },
  en: {
    locale: "en",
    nav: { howItWorks: "How it works", plans: "Plans", samples: "Samples", faq: "FAQ", start: "Create a shelf" },
    hero: {
      pill: "Turn reunions into picture books.",
      h1A: ["Make a picture book", "from everyone's memories."],
      h1B: ["The stories you tell", "become a book."],
      h1C: ["Once upon a time,", "we were here together."],
      sub: "An AI gently interviews you, then writes and illustrates the book. Share a link and read it together — like that day, all over again.",
      ctaPrimary: "Create a shelf — free",
      ctaSecondary: "Read a sample",
      microcopy: "Organizers make the shelf. Guests make their own book. No sign-up.",
    },
    how: {
      eyebrow: "How it works",
      title: "Three steps, one book",
      steps: [
        { n: "01", t: "Make a shelf", d: "An organizer names the shelf and shares the invite URL. No account needed." },
        { n: "02", t: "Let the AI interview", d: "Three to ten gentle turns. Up to 500 characters per answer — like a conversation." },
        { n: "03", t: "Become a book", d: "AI drafts the text and illustrations. Read right after checkout; share with friends." },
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
        { q: "Hey, long time! How's life been since graduation?", a: "I lived in Tokyo for a stretch, then moved back home five years ago." },
        { q: "Oh wow. What were the Tokyo days like?", a: "I was an editor at a publishing house. Last train home every night." },
        { q: "Sounds intense. What pulled you back?", a: "My dad got sick. I took over the family bakery." },
        { q: "And that's what you do now?", a: "Yep — 4am starts. I'm finally putting my own recipes on the shelf." },
        { q: "Lovely. What would your high-school self say if she saw you now?", a: "" },
      ],
      progress: "Turn {n}/{total}",
    },
    plans: {
      eyebrow: "Pricing",
      title: "Pick by page count",
      sub: "Pay with Stripe. No account — just an email address.",
      fixed: [
        { id: "light", name: "Light", pages: 4, price: 1280, tag: "A quick one" },
        { id: "standard", name: "Standard", pages: 6, price: 2480, tag: "Most loved", featured: true },
        { id: "premium", name: "Premium", pages: 12, price: 3980, tag: "Take your time" },
      ],
      customLabel: "Custom",
      customDesc: "13–30 pages, your call. ¥380 + ¥300 × pages.",
      pagesLabel: "Pages",
      includes: "What's inside",
      bullets: ["Text + illustration generation", "Unlimited shareable link", "Likes & comments", "Pay again to regenerate"],
      cta: "Build with this plan",
    },
    styles: {
      eyebrow: "Illustration styles",
      title: "Twelve different touches",
      items: ["Watercolor", "Storybook", "Showa retro", "Ukiyo-e", "Manga", "Oil paint", "Pencil", "Pixel", "Anime", "Sumi-e", "Crayon", "Pop art"],
    },
    progress: {
      eyebrow: "Generating",
      title: "Your book is being made",
      sub: "Draft → text → palette → illustration. About 2–4 minutes.",
      stages: ["Summarizing answers", "Writing the text", "Page layout", "Illustration sketch", "Color and polish"],
    },
    share: {
      eyebrow: "Share & comment",
      title: "Read it again — with the friends who lived it",
      sub: "Public links never expire. Likes and comments, AI-moderated.",
      reactions: { like: "Like", comment: "Comment" },
      comments: [
        { who: "Yuki", when: "2m ago", txt: "I'd completely forgotten the storage shed… and the drawing is spot on." },
        { who: "Nao", when: "12m ago", txt: "Wasn't that dog adopted by your grandma? Such a sweet memory." },
        { who: "Mika", when: "1h ago", txt: "Pretty sure we were all wearing that ugly track jacket 🐕" },
      ],
      input: "Add a comment…",
    },
    faq: {
      eyebrow: "FAQ",
      title: "A little more, if you'd like",
      items: [
        { q: "Do I need an account?", a: "Nope. Ownership is kept in your browser via a secure cookie." },
        { q: "How long are shared links valid?", a: "They never expire — come back anytime." },
        { q: "What about mean comments?", a: "AI moderates submissions, and owners can delete any comment." },
        { q: "How do I pay?", a: "Stripe checkout. Just your email — no account needed." },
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
        { name: "Sayaka T.", role: "Organizer · class of '04 reunion", color: "var(--accent)", txt: "As organizer, my biggest fear was that awkward silence — not knowing what anyone's been up to. But the books revealed job changes, moves, even family news ahead of time, so the whole night turned into 'wait, tell me more about THAT!'", book: "Field trip, 3rd year" },
        { name: "Hiroki M.", role: "10-year reunion", color: "var(--leaf)", txt: "Stuff that's awkward to bring up over text somehow reads naturally in a picture book. At the reunion I could just say 'I read your book, that sounded rough' — and the mood instantly warmed up.", book: "Festival, sophomore year" },
      ],
      stats: [
        { n: "1,284", l: "books written" },
        { n: "32,180", l: "memories collected" },
        { n: "4.8★", l: "average rating" },
      ],
    },
  },
};
