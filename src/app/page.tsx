import Image from "next/image";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  ChatBubbleIcon,
  BookCompletedIcon,
  BookStackIcon,
  LinkIcon,
} from "@/components/Icons";
import PageTurnBook from "@/components/PageTurnBook";
import HeroVisual from "@/components/lp/HeroVisual";
import ShowcaseGrid from "@/components/lp/ShowcaseGrid";
import PricingTable from "@/components/lp/PricingTable";
import TestimonialRow from "@/components/lp/TestimonialRow";
import Faq from "@/components/lp/Faq";

function stepImage(name: string): string | null {
  const abs = path.join(process.cwd(), `public/lp/${name}.png`);
  try {
    if (fs.existsSync(abs)) return `/lp/${name}.png`;
  } catch {
    return null;
  }
  return null;
}

export default function Home() {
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
    },
    {
      number: "2",
      title: "当日の会話が、思い出話だけで終わらない。",
      desc: "あの頃の話に加えて、いま何を大事にしているかまで見えるので、再会が一段深くなります。",
      bullets: ["幹事が場を回しやすい", "参加者同士の会話も広がる"],
    },
    {
      number: "3",
      title: "その日で終わらず、同期の本棚として残る。",
      desc: "名簿や写真共有だけでは残らない、その人らしさが本棚に蓄積されます。次の再会まで資産として残せます。",
      bullets: ["当日の記念になる", "次回の声掛けや案内にも活かせる"],
    },
  ];

  const practicalFlow = [
    {
      title: "幹事が本棚をつくる",
      desc: "会の名前を入力すると、本棚と参加用URLがその場で発行されます。",
    },
    {
      title: "参加者が絵本をつくる",
      desc: "URLから入り、5つの質問に答えるだけ。写真や長文の準備は要りません。",
    },
    {
      title: "当日は本棚を見ながら話せる",
      desc: "再会前に読んでも、当日に開いてもいい。話したい相手が自然に見つかります。",
    },
  ];

  return (
    <div className="lp-full-bleed">
      <section className="lp-section lp-section--hero">
        <div className="lp-container lp-hero">
          <div className="lp-hero__copy">
            <p className="lp-kicker">同窓会幹事のための、おもいでえほん</p>
            <h1 className="lp-hero__title">
              同窓会が、
              <br />
              近況報告だけで終わらなくなる。
            </h1>
            <p className="lp-hero__lead">
              幹事が無料で本棚をつくり、招待URLを送るだけ。
              <br />
              参加者の人生が一冊ずつ絵本になって集まり、会う前から会話が始まります。
            </p>
            <div className="lp-cta-row">
              <a href="/shelf/new" className="btn-primary text-base sm:text-lg px-8">
                無料で本棚を作る
              </a>
              <a href="#participant-guide" className="btn-secondary text-sm">
                参加URLを受け取った方はこちら
              </a>
            </div>
            <ul className="lp-hero__notes">
              <li>幹事の準備は最小限</li>
              <li>会う前から、みんなの人生を読める</li>
              <li>その日で終わらず、本棚として残る</li>
            </ul>
          </div>
          <div className="lp-hero__visual">
            <HeroVisual />
          </div>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-container">
          <div className="lp-simple-panel">
            <p className="lp-kicker">幹事の準備はたった3ステップ</p>
            <h2 className="lp-section__title">幹事がやることは3つだけ</h2>
            <div className="lp-steps-grid">
              {quickSteps.map((step) => {
                const illus = stepImage(step.illusKey);
                return (
                  <article key={step.step} className="lp-step-card">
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
                    <p className="lp-step-card__number">{step.step}</p>
                    <h3 className="lp-step-card__title">{step.title}</h3>
                    <p className="lp-step-card__body">{step.text}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section lp-section--tint" id="participant-guide">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">本棚をつくると、再会が深くなる</p>
            <h2 className="lp-section__title">本棚をつくると、再会が深くなる3つの理由</h2>
          </div>
          <div className="lp-benefits">
            {benefits.map((benefit) => (
              <article key={benefit.number} className="lp-benefit">
                <div className="lp-benefit__header">
                  <span className="lp-benefit__number">{benefit.number}</span>
                  <h3 className="lp-benefit__title">{benefit.title}</h3>
                </div>
                <p className="lp-benefit__body">{benefit.desc}</p>
                <ul className="lp-benefit__list">
                  {benefit.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="showcase">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">3つのイラストスタイルから選べます</p>
            <h2 className="lp-section__title">どんな絵本ができるか、雰囲気をのぞき見。</h2>
          </div>
          <ShowcaseGrid />
        </div>
      </section>

      <section className="lp-section lp-section--tint">
        <div className="lp-container lp-middle">
          <div className="lp-middle__visual">
            <PageTurnBook
              testId="page-turn-book-middle"
              variant="compact"
              eyebrow="INVITATION"
              title="みんなの近況"
              lines={["子どものこと", "仕事のこと", "今の暮らし", "次に挑戦したいこと"]}
            />
          </div>
          <div className="lp-middle__copy">
            <p className="lp-kicker">準備も、当日の会話も、あとから残すことも</p>
            <h2 className="lp-section__title">会う前から、同窓会の空気をつくれる</h2>
            <div className="lp-flow-list">
              {practicalFlow.map((item, index) => (
                <div key={item.title} className="lp-flow-item">
                  <span className="lp-flow-item__index">0{index + 1}</span>
                  <div>
                    <h3 className="lp-flow-item__title">{item.title}</h3>
                    <p className="lp-flow-item__body">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
            <a href="/shelf/new" className="btn-primary text-base px-8 self-start">
              まずは無料で本棚を作る
            </a>
          </div>
        </div>
      </section>

      <section className="lp-section" id="pricing">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">料金プラン</p>
            <h2 className="lp-section__title">人数に合わせて、1冊ずつ選べる。</h2>
            <p className="lp-hero__lead">
              本棚の作成は無料。絵本を1冊つくるときに、ページ数に応じたプラン料金がかかります。
            </p>
          </div>
          <PricingTable />
        </div>
      </section>

      <section className="lp-section lp-section--tint" id="voices">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">利用シーン</p>
            <h2 className="lp-section__title">こんな使い方をイメージしています。</h2>
          </div>
          <TestimonialRow />
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-container">
          <div className="lp-section-heading">
            <p className="lp-kicker">目的に合わせて、続きから</p>
            <h2 className="lp-section__title">あなたの目的に合わせて、すぐ始められます</h2>
          </div>
          <div className="lp-dual-grid">
            <article className="lp-guide-card">
              <div className="lp-guide-card__icon">
                <BookStackIcon className="h-7 w-7" />
              </div>
              <h3 className="lp-guide-card__title">すでに本棚を作った幹事へ</h3>
              <p className="lp-guide-card__body">
                もう一度URLを確認したい、公開本棚を見たい、参加者への案内を再送したい場合はこちら。
              </p>
              <a href="/shelf/new" className="btn-secondary text-sm self-start">
                本棚を作る / 確認する
              </a>
            </article>
            <article className="lp-guide-card">
              <div className="lp-guide-card__icon">
                <ChatBubbleIcon className="h-7 w-7" />
              </div>
              <h3 className="lp-guide-card__title">招待URLを受け取った方へ</h3>
              <p className="lp-guide-card__body">
                参加者はURLから入り、5つの質問に答えるだけ。自分の絵本を作って本棚に並べられます。
              </p>
              <a href="#participant-guide" className="btn-secondary text-sm self-start">
                参加方法を見る
              </a>
            </article>
          </div>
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
          <div className="lp-final__visual">
            <PageTurnBook
              testId="page-turn-book-cta"
              variant="cta"
              eyebrow="MEMORY BOOK"
              title="再会のあとに残るもの"
              lines={["あの人の今", "あの頃の続き", "次に会う理由", "同期の本棚"]}
            />
          </div>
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
                className="inline-flex items-center justify-center rounded-full border border-white/30 px-6 py-4 text-sm font-medium text-white transition-colors duration-200 hover:bg-white/10"
              >
                すでにある絵本を見る
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
