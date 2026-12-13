// JP / EN copy for the omoide-ehon landing page (variant C · Storybook Shelf).
// Ported from the Claude Design handoff (storybook/project/components/i18n.js).

import type { SupportedLocale } from "@/lib/i18n";

// Single source of truth for the locale union — the landing page and the
// next-intl chrome must not be able to drift apart.
export type Locale = SupportedLocale;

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
  /** The service name as the app header shows it (UX-07: no "omoide·ehon"). */
  brand: string;
  /** Accessible name of the opening-book animation in the hero. */
  heroAnimationLabel: string;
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
  personalization: { title: string; profile: string; photos: string };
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
    freeBanner: {
      badge: string;
      title: string;
      desc: string;
      price: string;
    };
    fixed: PlanFixed[];
    customLabel: string;
    customDesc: string;
    pagesLabel: string;
    includes: string;
    bullets: string[];
    cta: string;
    /** The plan is chosen by each participant after their interview (UX-08). */
    ctaNote: string;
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
    send: string;
    // F-6: 見本の絵本・いいね・コメントはデモ。実データと誤認させない。
    sampleNote: string;
  };
  faq: { eyebrow: string; title: string; items: FaqItem[] };
  foot: { tag: string };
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
    brand: "おもいだな",
    heroAnimationLabel: "絵本が開くアニメーション",
    nav: { howItWorks: "つくりかた", plans: "料金", samples: "見本", faq: "よくある質問", start: "本棚をつくる" },
    hero: {
      pill: "同窓会の前に、みんなの“今”を絵本に。",
      h1A: ["みんなの記憶を、", "一冊の絵本にする。"],
      h1B: ["話したこと、それは", "ぜんぶ絵本になる。"],
      h1C: ["みんなの人生を、", "一冊の絵本にする。"],
      sub: "5問のAIインタビューに答えるだけで、一人ひとりの「今」がイラスト付き絵本に。URLを配るだけで、同窓会や帰省のまえに仲間の本棚ができあがります。",
      ctaPrimary: "本棚をつくる（無料）",
      ctaSecondary: "見本イメージを見る",
      microcopy: "幹事は本棚を、参加者は自分の絵本を。アカウント登録なし。",
    },
    how: {
      eyebrow: "つくりかた",
      title: "話したことが、一冊になるまで",
      steps: [
        { n: "01", t: "本棚をつくる", d: "幹事が本棚名を入力し、参加URLを配るだけ。アカウント登録はいりません。" },
        { n: "02", t: "AIがインタビュー", d: "基本5問・約3分。旧友に話すように、いまの近況を答えるだけ。" },
        { n: "03", t: "原稿と挿絵をつくる", d: "好きな絵のタッチとページ数を選ぶと、AIが回答をもとに本文と挿絵をつくります。" },
        { n: "04", t: "写真を選ぶ", d: "手元に残したい一枚があれば、表紙や挿絵を自分の写真に差し替えられます。" },
        { n: "05", t: "自分の言葉に直す", d: "できあがった絵本を読み返し、題名や本文を編集。事実や言い回しを確かめます。" },
        { n: "06", t: "再会の日にひらく", d: "デジタル絵本を本棚で共有。会場でも、来られなかった友人とも、同じURLから読めます。" },
      ],
    },
    personalization: {
      title: "会う前に、あの人の卒業後を知る。",
      profile: "卒業してからの歩みや、今の仕事、最近夢中になっていること。絵本のはじめやおわりに、自分の言葉でプロフィールを添えられます。SNSも、載せたいものだけ。",
      photos: "表紙や本文のイラストは、当時の写真や今の一枚に差し替えられます。",
    },
    demo: {
      eyebrow: "AIインタビュー",
      title: "話すように、近況を集める",
      sub: "基本5問・約3分の対話。1回の回答は最大500文字。むずかしくありません。",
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
      title: "まずは2ページ無料で。もっと残すならページ数で選ぶ",
      sub: "2ページの無料ミニ絵本はカード登録もメールも不要。有料プランはStripeでの決済後、約2〜5分で読めます。紙の本の印刷・配送はありません。",
      freeBanner: {
        badge: "無料お試し",
        title: "2ページ ミニ絵本（そのまま本棚公開OK）",
        desc: "インタビュー後にすぐ無料で作成できます。もっと広げたくなったら、完成した2枚の絵を引き継いで有料プランへアップグレード可能（写真に差し替えた場合を除く）。",
        price: "¥0",
      },
      fixed: [
        { id: "light", name: "ライト", pages: 6, price: 680, tag: "気軽に1冊" },
        { id: "standard", name: "スタンダード", pages: 10, price: 980, tag: "10ページで綴る", featured: true },
        { id: "premium", name: "プレミアム", pages: 16, price: 1480, tag: "じっくり1冊" },
      ],
      customLabel: "カスタム",
      customDesc: "17〜30ページで自由に。200円 + 80円 × ページ数",
      pagesLabel: "ページ数",
      includes: "ふくまれるもの",
      bullets: ["本文 + イラスト生成", "共有リンク（無期限）", "いいね・コメント機能", "専用表紙（有料プラン）"],
      cta: "本棚をつくって始める",
      ctaNote: "インタビューのあと、まずは無料2ページで試すことも、そのまま有料プランを選ぶこともできます。",
    },
    styles: {
      eyebrow: "イラストスタイル",
      title: "絵柄を選んで、表紙を見比べる",
      items: ["水彩", "絵本風", "昭和レトロ", "浮世絵", "マンガ", "油絵", "鉛筆", "ドット絵", "アニメ", "水墨画", "クレヨン", "ポップアート"],
    },
    progress: {
      eyebrow: "生成中",
      title: "絵本ができていきます",
      sub: "本文 → 下書き → 配色 → イラスト。完成までおよそ2〜5分。",
      stages: ["回答の要約", "本文の生成", "ページ割り", "イラスト下絵", "彩色と仕上げ"],
    },
    share: {
      eyebrow: "共有・コメント",
      title: "「卒業から、今日まで。」を読む",
      sub: "公開リンクは無期限。いいねとコメント、AIモデレーション付き。",
      reactions: { like: "いいね", comment: "コメント" },
      comments: [],
      input: "コメントを書く…",
      send: "コメントを送信",
      sampleNote: "※ 見本はイメージです。物語は架空で、写真風の画像はAIで生成しています。いいね・コメントは操作を試せるデモで、実際には保存・公開されません。",
    },
    faq: {
      eyebrow: "よくある質問",
      title: "もうすこし知りたい方へ",
      items: [
        { q: "文章を書くのが苦手でも作れますか？", a: "はい。質問に短い言葉で答えるだけでも始められます。AIがまとめた文章は、共有する前に自分で書き直せます。" },
        { q: "写真がほとんど残っていません。", a: "写真がなくても、回答をもとにAIが挿絵を描きます。あとから一枚だけ写真に替えることもできます。" },
        { q: "アカウント登録は必要ですか？", a: "いりません。所有者の証はブラウザのCookieで保持されます。" },
        { q: "共有リンクはいつまで有効ですか？", a: "期限はありません。いつでも見返せます。" },
        { q: "コメントの誹謗中傷が心配です。", a: "コメントは公開前にAIで内容をチェックします。絵本の持ち主と本棚の幹事は、共有ページからコメントを削除できます。通報を受けたコメントはサポートでも削除します。" },
        { q: "支払い方法は？", a: "Stripeでカード決済。メールアドレスのみで完結します。" },
        { q: "料金はいくらですか？", a: "本棚づくり・インタビュー・2ページのミニ絵本作成まで無料です（1日上限あり）。もっと詳しく残したいときは、ライト¥680（6ページ）〜プレミアム¥1,480（16ページ）、カスタムは17〜30ページ（¥200＋¥80×ページ数）で選べます。" },
        { q: "生成に失敗したら返金されますか？", a: "はい。絵本の生成に失敗した場合や、一部のページの挿絵が作れなかった場合は、自動的に全額返金されます。安心してお試しください。" },
        { q: "絵本ができるまでどのくらいかかりますか？", a: "決済後、およそ2〜5分で読める状態になります。生成中に画面を閉じても大丈夫。あとでマイライブラリからいつでも開けます。" },
      ],
    },
    foot: {
      tag: "思い出を、一冊に。",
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
    brand: "Omoidana",
    heroAnimationLabel: "Animation of a picture book opening",
    nav: { howItWorks: "How it works", plans: "Pricing", samples: "See a sample", faq: "FAQ", start: "Start for free" },
    hero: {
      pill: "Catch up before the reunion.",
      h1A: ["Every story, every life,", "beautifully illustrated."],
      h1B: ["The stories you shared", "deserve a book."],
      h1C: ["Every life story,", "beautifully illustrated."],
      sub: "Answer five quick questions about your life right now. AI turns your update into an illustrated book — yours to keep, shareable with one link.",
      ctaPrimary: "Start your shelf — free",
      ctaSecondary: "See a sample preview",
      microcopy: "The organizer creates the shelf. Each guest makes their own book. No account needed.",
    },
    how: {
      eyebrow: "How it works",
      title: "From conversation to picture book",
      steps: [
        { n: "01", t: "Create your shelf", d: "Name the shelf and share the invite link. No account needed — anyone with the URL can join." },
        { n: "02", t: "Answer a few questions", d: "Five quick prompts, about three minutes. Feels like catching up over coffee." },
        { n: "03", t: "Make a draft", d: "Choose an art style and length. AI turns your answers into a story with illustrations." },
        { n: "04", t: "Pick photos", d: "Replace the cover or any illustration with a photo from your collection if you like." },
        { n: "05", t: "Read and revise", d: "Check the details, edit the text and choose a title that feels like yours." },
        { n: "06", t: "Open at the reunion", d: "Share the digital book on the shelf. Send the link to friends who couldn’t make it, too." },
      ],
    },
    personalization: {
      title: "Catch up before you see each other.",
      profile: "Write about life after graduation, your work, or what you love doing now. Add a profile in your own words at the start or end of the book, along with any social links you’d like to share.",
      photos: "You can replace the cover or any story illustration with a photo from then or now.",
    },
    demo: {
      eyebrow: "AI interview",
      title: "It feels like a conversation",
      sub: "Five quick prompts. Write as much or as little as feels right — there are no wrong answers.",
      starter: "Start over",
      placeholder: "Write whatever comes to mind…",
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
      title: "Start with 2 free pages, then pick your length",
      sub: "No card or email needed for your free 2-page mini-book. Paid books are usually ready 2–5 minutes after Stripe checkout. Digital only, with no printing or shipping.",
      freeBanner: {
        badge: "Free trial",
        title: "2-page mini-book (shelf publishing included)",
        desc: "Create one right after your interview at ¥0. Ready for more? Upgrade anytime and keep your 2 finished illustrations (unless you replaced one with a photo).",
        price: "¥0",
      },
      fixed: [
        { id: "light", name: "Light", pages: 6, price: 680, tag: "Just the highlights" },
        { id: "standard", name: "Standard", pages: 10, price: 980, tag: "10 pages", featured: true },
        { id: "premium", name: "Premium", pages: 16, price: 1480, tag: "The full story" },
      ],
      customLabel: "Custom",
      customDesc: "17–30 pages, your way. ¥200 + ¥80 × pages.",
      pagesLabel: "Pages",
      includes: "Everything included",
      bullets: ["Text + illustration generation", "Shareable link, no expiry", "Reactions & comments", "Dedicated cover (paid plans)"],
      cta: "Start a shelf",
      ctaNote: "After the interview, start with a free 2-page mini-book or jump straight into a paid plan.",
    },
    styles: {
      eyebrow: "Illustration styles",
      title: "Try a cover style",
      items: ["Watercolor", "Storybook", "Showa retro", "Ukiyo-e", "Manga", "Oil paint", "Pencil", "Pixel", "Anime", "Sumi-e", "Crayon", "Pop art"],
    },
    progress: {
      eyebrow: "Generating",
      title: "Your book is taking shape",
      sub: "Draft → text → palette → illustrations. About 2–5 minutes.",
      stages: ["Reading your answers", "Writing your story", "Laying out the pages", "Sketching illustrations", "Adding color and polish"],
    },
    share: {
      eyebrow: "Share & comment",
      title: "Read a sample of “Since Graduation”",
      sub: "Shareable links never expire. Reactions and comments, AI-moderated.",
      reactions: { like: "Like", comment: "Comment" },
      comments: [],
      input: "Leave a comment…",
      send: "Send comment",
      sampleNote: "* This is a sample for illustration. The story is fictional and the images are AI-generated. The likes and comments here are a demo you can try; nothing is saved or published.",
    },
    faq: {
      eyebrow: "FAQ",
      title: "Got questions?",
      items: [
        { q: "What if writing is hard for me?", a: "Short answers are enough. You can edit the AI draft before sharing." },
        { q: "Do I need photos?", a: "No. AI illustrates your story. You can swap in a photo later." },
        { q: "Do I need an account?", a: "No. Your book is tied to your browser — no sign-up, no login, ever." },
        { q: "How long do shared links last?", a: "Forever. Come back and read it any time." },
        { q: "What if someone leaves a rude comment?", a: "Every comment is checked by AI before it goes live. The book's owner and the shelf organizer can delete comments from the share page, and our support team also removes reported comments." },
        { q: "How do I pay?", a: "Stripe checkout — credit or debit card. Just your email. No account needed." },
        { q: "How much does it cost?", a: "Creating a shelf, the interview, and a 2-page mini-book are all free (subject to a daily cap). For a full book, paid plans run from Light ¥680 (6 pages) to Premium ¥1,480 (16 pages), or Custom at 17–30 pages (¥200 + ¥80 × pages)." },
        { q: "Do I get a refund if generation fails?", a: "Yes. If your book fails to generate, you're automatically refunded in full — there's no risk in trying." },
        { q: "How long until my book is ready?", a: "About 2–5 minutes after checkout. You can safely close the tab while it generates and open it later from My Library." },
      ],
    },
    foot: {
      tag: "Memories, bound together.",
    },
    testimonials: {
      eyebrow: "What people say",
      title: "1,284 memory books, and counting",
      items: [
        { name: "Sayaka T.", role: "Organizer · class of '04 reunion", color: "var(--accent)", txt: "As organizer, my biggest fear was that awkward first hour — not knowing what anyone had been up to. The books took care of it. Job changes, moves, family news — we knew it all before we arrived. The whole night turned into 'wait, tell me more about THAT!'", book: "Field trip, 3rd year" },
        { name: "Hiroki M.", role: "10-year reunion", color: "var(--leaf)", txt: "Some things are too awkward to bring up over text. But in a picture book the same story reads completely naturally. At the reunion I could say 'I read your book — that sounded really hard' — and the whole room just warmed up.", book: "Culture fest, sophomore year" },
      ],
      stats: [
        { n: "1,284", l: "books created" },
        { n: "32,180", l: "memories collected" },
        { n: "4.8★", l: "average rating" },
      ],
    },
  },
};
