import Image from "next/image";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  BookCompletedIcon,
  BookOpenIcon,
  BookStackIcon,
  ChevronRightIcon,
  LinkIcon,
} from "@/components/Icons";
import HeroVisual from "@/components/lp/HeroVisual";
import ShowcaseGrid from "@/components/lp/ShowcaseGrid";
import PricingTable from "@/components/lp/PricingTable";
import Faq from "@/components/lp/Faq";

function lpImage(name: string): string | null {
  const abs = path.join(process.cwd(), `public/lp/${name}.png`);
  try {
    if (fs.existsSync(abs)) return `/lp/${name}.png`;
  } catch {
    return null;
  }
  return null;
}

export default function Home() {
  const heroNavItems = [
    { label: "特徴", href: "#features" },
    { label: "使い方", href: "#how-it-works" },
    { label: "料金", href: "#pricing" },
    { label: "利用シーン", href: "#voices" },
    { label: "よくある質問", href: "#faq" },
    { label: "マイライブラリ", href: "/library" },
  ];

  const heroHighlights = [
    {
      title: "本棚作成は無料",
      icon: <BookStackIcon className="h-7 w-7" />,
    },
    {
      title: "幹事の手間は最小限",
      icon: (
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7.5v5l3 2" />
        </svg>
      ),
    },
    {
      title: "スマホでかんたん",
      icon: (
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
          <path d="M10.5 5.5h3" />
          <circle cx="12" cy="18.2" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      ),
    },
  ];

  const quickSteps = [
    {
      step: "01",
      title: "無料で本棚をつくる",
      text: "同期会の名前を入れるだけで、幹事用の本棚と招待URLを発行できます。",
      icon: <BookStackIcon className="h-7 w-7" />,
      illusKey: "step-01",
    },
    {
      step: "02",
      title: "URLをみんなに送る",
      text: "参加者は受け取ったURLから入り、5つの質問に答えるだけで絵本を作れます。",
      icon: <LinkIcon className="h-7 w-7" />,
      illusKey: "step-02",
    },
    {
      step: "03",
      title: "本棚に人生が集まる",
      text: "当日までに一冊ずつ集まり、再会前からみんなの今を読める状態になります。",
      icon: <BookCompletedIcon className="h-7 w-7" />,
      illusKey: "step-03",
    },
  ];

  const benefits = [
    {
      number: "1",
      title: "会う前から、みんなの人生を読める。",
      desc: "最近の仕事、家族、大切にしていることが絵本になるから、再会前から会話の糸口が増えます。",
      bullets: ["浅い近況確認で終わりにくい", "話しかけるきっかけが自然に見つかる"],
      illusKey: "showcase-storybook",
    },
    {
      number: "2",
      title: "当日の会話が、思い出話だけで終わらない。",
      desc: "あの頃の話に加えて、いま何を大事にしているかまで見えるので、再会が一段深くなります。",
      bullets: ["幹事が場を回しやすい", "参加者同士の会話も広がる"],
      illusKey: "step-03",
    },
    {
      number: "3",
      title: "その日で終わらず、同期の本棚として残る。",
      desc: "名簿や写真共有だけでは残らない、その人らしさが本棚に蓄積されます。次の再会まで資産として残せます。",
      bullets: ["当日の記念になる", "次回の声掛けや案内にも活かせる"],
      illusKey: "step-01",
    },
  ];

  const usageCards = [
    {
      step: "1",
      title: "幹事が本棚をつくる",
      desc: "会名と開催日を入れるだけで、すぐに本棚と招待導線が完成します。",
      photoSrc:
        "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=900&q=82",
      photoAlt: "テーブルでノートパソコンを囲みながら同窓会準備を進める人たち",
    },
    {
      step: "2",
      title: "参加者が質問に答える",
      desc: "スマホで5つの質問に答えるだけ。文章が苦手でも大丈夫です。",
      photoSrc:
        "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=82",
      photoAlt: "スマートフォンとノートパソコンでオンライン入力をする手元",
    },
    {
      step: "3",
      title: "当日、本棚を見ながら自然に会話",
      desc: "絵本をきっかけに、自然と会話が深まり、再会の時間が豊かになります。",
      photoSrc:
        "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=900&q=82",
      photoAlt: "再会した人たちが集まり笑顔で会話している様子",
    },
  ];

  return (
    <div className="lp-full-bleed">
      <section className="lp-section lp-section--hero">
        <div className="lp-hero-shell">
          <div className="lp-container lp-hero-stage">
            <header className="lp-hero-nav">
              <a href="/" className="lp-hero-brand" aria-label="おもいでえほん ホーム">
                <span className="lp-hero-brand__icon" aria-hidden>
                  <BookOpenIcon size={34} />
                </span>
                <span className="lp-hero-brand__text">おもいでえほん</span>
              </a>
              <nav className="lp-hero-nav__menu" aria-label="ホームセクション">
                {heroNavItems.map((item) => (
                  <a key={item.label} href={item.href} className="lp-hero-nav__link">
                    {item.label}
                  </a>
                ))}
              </nav>
              <a href="#voices" className="lp-hero-nav__invite">
                <span>招待URLを受け取った方はこちら</span>
                <ChevronRightIcon className="h-4 w-4" />
              </a>
            </header>

            <div className="lp-hero">
              <div className="lp-hero__copy">
                <div className="lp-hero-intro">
                  <p className="lp-hero-intro__text">同窓会の再会を、もっと深く。</p>
                  <svg
                    className="lp-hero-intro__line"
                    viewBox="0 0 360 36"
                    fill="none"
                    aria-hidden
                  >
                    <path
                      d="M3 21C58 35 120 5 179 20C240 36 301 9 357 20"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M203 19C206 19 208 21 208 24C208 27 205 29 202 29C199 29 197 27 197 24C197 21 199 19 202 19Z"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <h1 className="lp-hero-display">
                  会う前から、
                  <br />
                  みんなの人生を読む。
                </h1>

                <div className="lp-hero-body">
                  <p>
                    おもいでえほんは、同窓会の幹事が無料で“同期の本棚”をつくり、
                    みんなの近況や人生の今を絵本として集められるサービスです。
                  </p>
                  <p>
                    会う前から一人ひとりの今に触れられるから、
                    同窓会の会話が、もっと深く、あたたかくなります。
                  </p>
                </div>

                <div className="lp-hero-actions">
                  <a href="/shelf/new" className="lp-hero-cta lp-hero-cta--primary">
                    <span>無料で本棚を作る</span>
                    <ChevronRightIcon className="h-6 w-6" />
                  </a>
                  <a
                    href="#voices"
                    className="lp-hero-cta lp-hero-cta--secondary"
                  >
                    <span>招待URLを受け取った方はこちら</span>
                    <ChevronRightIcon className="h-5 w-5" />
                  </a>
                </div>
                <a href="/library" className="lp-hero-inline-link">
                  すでにある絵本を見る
                </a>

                <div className="lp-hero-highlights" role="list" aria-label="サービスの特徴">
                  {heroHighlights.map((item) => (
                    <div key={item.title} className="lp-hero-highlight" role="listitem">
                      <span className="lp-hero-highlight__icon" aria-hidden>
                        {item.icon}
                      </span>
                      <span>{item.title}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="lp-hero__visual">
                <HeroVisual />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section" id="how-it-works">
        <div className="lp-container">
          <div className="lp-simple-panel">
            <p className="lp-kicker">幹事の準備はたった3ステップ</p>
            <h2 className="lp-section__title">幹事がやることは、たった3つ。</h2>
            <div className="lp-steps-grid">
              {quickSteps.map((step) => {
                const illus = lpImage(step.illusKey);
                return (
                  <article key={step.step} className="lp-step-card">
                    <p className="lp-step-card__number lp-step-card__number--badge">
                      {step.step.replace(/^0/, "")}
                    </p>
                    <div className="lp-step-card__illus">
                      {illus ? (
                        <Image
                          src={illus}
                          alt=""
                          width={320}
                          height={320}
                          sizes="(min-width: 768px) 320px, 100vw"
                        />
                      ) : (
                        <div className="lp-step-card__illus-placeholder">
                          {step.icon}
                        </div>
                      )}
                    </div>
                    <h3 className="lp-step-card__title">{step.title}</h3>
                    <p className="lp-step-card__body">{step.text}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section lp-section--tint" id="features">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">同窓会の再会を、もっと深く</p>
            <h2 className="lp-section__title">同窓会の再会が、もっと深くなる3つの理由</h2>
          </div>
          <div className="lp-benefits">
            {benefits.map((benefit) => {
              const illus = lpImage(benefit.illusKey);
              return (
                <article key={benefit.number} className="lp-benefit">
                  <div className="lp-benefit__illus">
                    {illus ? (
                      <Image
                        src={illus}
                        alt=""
                        width={420}
                        height={260}
                        sizes="(min-width: 768px) 33vw, 100vw"
                      />
                    ) : null}
                  </div>
                  <div className="lp-benefit__header">
                    <span className="lp-benefit__number">{benefit.number}</span>
                    <h3 className="lp-benefit__title">{benefit.title}</h3>
                  </div>
                  <p className="lp-benefit__body">{benefit.desc}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="lp-section" id="showcase">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">やさしいタッチで、あなたの物語を表現します</p>
            <h2 className="lp-section__title">絵本のスタイル</h2>
          </div>
          <ShowcaseGrid />
        </div>
      </section>

      <section className="lp-section lp-section--tint" id="voices">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">幹事も、参加者も、かんたん</p>
            <h2 className="lp-section__title">利用イメージ</h2>
          </div>
          <div className="lp-usage-grid">
            {usageCards.map((item) => (
              <article key={item.title} className="lp-usage-card">
                <p className="lp-usage-card__number">{item.step}</p>
                <div className="lp-usage-card__illus">
                  <img
                    src={item.photoSrc}
                    alt={item.photoAlt}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <h3 className="lp-usage-card__title">{item.title}</h3>
                <p className="lp-usage-card__body">{item.desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="pricing">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">料金プラン</p>
            <h2 className="lp-section__title">本棚の作成は無料。絵本は1冊ごとにお選びいただけます。</h2>
            <p className="lp-hero__lead">
              同窓会の準備を始めるのは無料。参加者ごとに、ちょうどいいボリュームの絵本を選べます。
            </p>
          </div>
          <PricingTable />
        </div>
      </section>

      <section className="lp-section lp-section--tint" id="faq">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">よくあるご質問</p>
            <h2 className="lp-section__title">気になることに、先にお答えします。</h2>
          </div>
          <Faq />
        </div>
      </section>

      <section className="lp-section lp-section--final">
        <div className="lp-container lp-final">
          <div className="lp-final__copy">
            <p className="lp-kicker lp-kicker--inverse">最後にひとつだけ</p>
            <h2 className="lp-final__title">今年の同窓会を、忘れられない再会に。</h2>
            <p className="lp-final__lead">
              まずは幹事が、本棚をひとつ作るだけ。
              <br />
              その一歩で、会う前から会話が始まる同窓会になります。
            </p>
            <div className="lp-cta-row">
              <a
                href="/shelf/new"
                className="inline-flex items-center justify-center rounded-full bg-white px-8 py-4 text-base font-medium text-[#111111] transition-colors duration-200 hover:bg-[#E5E5E5]"
              >
                無料で本棚を作る
              </a>
              <a
                href="/library"
                className="inline-flex items-center justify-center rounded-full border border-[#d5b9aa] px-6 py-4 text-sm font-medium text-[#5a4132] transition-colors duration-200 hover:bg-white/70"
              >
                すでにある絵本を見る
              </a>
            </div>
          </div>
          <div className="lp-final__visual">
            <div className="lp-final-book" data-testid="page-turn-book-cta" aria-hidden="true">
              <div className="lp-final-book__sheet lp-final-book__sheet--back" />
              <div className="lp-final-book__sheet lp-final-book__sheet--mid" />
              <div className="lp-final-book__spread">
                <div className="lp-final-book__page">
                  <Image
                    src="/lp/showcase-watercolor.png"
                    alt=""
                    fill
                    sizes="(min-width: 768px) 26vw, 100vw"
                    className="lp-final-book__image"
                  />
                </div>
                <div className="lp-final-book__page">
                  <Image
                    src="/lp/showcase-storybook.png"
                    alt=""
                    fill
                    sizes="(min-width: 768px) 26vw, 100vw"
                    className="lp-final-book__image"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
