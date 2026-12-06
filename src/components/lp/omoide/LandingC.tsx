"use client";

// Production landing page — High-Impact Archive Editorial composition aligned
// directly to the live curved bookshelf (/shelf/[shareUuid] · ShelfArchive).

import { useState, type CSSProperties } from "react";
import { type Locale, OMOIDE_COPY } from "./copy";
import { LPNav, SHELF_NEW_HREF } from "./Nav";
import { HowItWorks, StylesSection, CtaBand, Footer } from "./Sections";
import { InterviewDemo } from "./InterviewDemo";
import { ShelfSection } from "./ShelfScene";
import { PlanPicker } from "./Pricing";
import { ShareSection } from "./Share";
import { Faq } from "./Faq";
import { LandingShelfArchive } from "./LandingShelfArchive";
import { heroBooks } from "./sampleShelf";

const SAMPLE_HREF = "#share";

export function LandingC({ initialLang = "ja", autoFlip = true }: { initialLang?: Locale; autoFlip?: boolean }) {
  const [lang, setLang] = useState<Locale>(initialLang);
  const copy = OMOIDE_COPY[lang];
  const ja = lang === "ja";

  const proofPoints = ja
    ? [
        { k: "約3分", v: "5問の対話に答えるだけ" },
        { k: "¥0から", v: "2ページ絵本まで無料作成" },
        { k: "登録不要", v: "URLを配るだけで本棚へ" },
      ]
    : [
        { k: "~3 min", v: "Answer 5 quick prompts" },
        { k: "Free", v: "2-page mini-book included" },
        { k: "No login", v: "Share one shelf link" },
      ];

  return (
    <div className="omoide omoide-root" data-screen-label="Archive Editorial" style={{ background: "var(--bg)" }}>
      <div className="omoide-grain" aria-hidden="true" />
      <LPNav copy={copy} lang={lang} setLang={setLang} variant="solid" />

      <section className="omoide-hero-section" style={{ position: "relative", overflow: "clip" }}>
        {/* Upper Hero Poster Stage */}
        <div className="omoide-pad omoide-hero-top">
          <div style={{ maxWidth: 1280, margin: "0 auto", position: "relative", zIndex: 1 }}>
            <div className="omoide-hero-masthead">
              <div className="omoide-hero-lead">
                <div className="omoide-hero-kicker">
                  <span className="omoide-hero-stamp">{ja ? "同窓会・帰省のまえに" : "BEFORE THE REUNION"}</span>
                  <span className="lp-eyebrow-rule" aria-hidden="true" />
                  <span className="omoide-hero-kicker-sub">
                    {ja ? "あの頃は、そして今は" : "The years between, finally written down"}
                  </span>
                </div>

                <h1
                  className="omoide-h1"
                  style={{
                    fontSize: ja ? "clamp(2.1rem, 4.3vw, 3.85rem)" : "clamp(2.05rem, 4.1vw, 3.6rem)",
                    margin: 0,
                    lineHeight: 1.13,
                    fontWeight: 700,
                    letterSpacing: ja ? "-0.02em" : "-0.025em",
                    color: "var(--ink)",
                  }}
                >
                  <span className="lp-rise-clip">
                    <span className="lp-rise-inner" style={{ "--rise-delay": "30ms" } as CSSProperties}>
                      {copy.hero.h1C[0]}
                    </span>
                  </span>
                  <span className="lp-rise-clip">
                    <span
                      className="lp-rise-inner omoide-hero-accent-line"
                      style={
                        {
                          "--rise-delay": "120ms",
                          color: "var(--cobalt)",
                          whiteSpace: ja ? "nowrap" : "normal",
                        } as CSSProperties
                      }
                    >
                      {copy.hero.h1C[1]}
                    </span>
                  </span>
                </h1>

                {/* High-contrast editorial proof ledger */}
                <dl className="omoide-hero-proof" aria-label={ja ? "おもいだなの特長" : "Key highlights"}>
                  {proofPoints.map((item) => (
                    <div key={item.k} className="omoide-hero-proof-item">
                      <dt>{item.k}</dt>
                      <dd>{item.v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="omoide-hero-aside">
                <p className="omoide-hero-sub">{copy.hero.sub}</p>

                <div className="omoide-hero-actions">
                  <a
                    className="btn btn-accent omoide-hero-cta-primary"
                    href={SHELF_NEW_HREF}
                    style={{ textDecoration: "none" }}
                  >
                    <span>{copy.hero.ctaPrimary}</span>
                    <span className="omoide-cta-arrow" aria-hidden="true">
                      →
                    </span>
                  </a>
                  <a
                    className="btn btn-ghost omoide-hero-cta-secondary"
                    href={SAMPLE_HREF}
                    style={{ textDecoration: "none" }}
                  >
                    {copy.hero.ctaSecondary}
                  </a>
                </div>

                <p className="omoide-hero-microcopy">
                  {copy.hero.microcopy}{" "}
                  <span>{ja ? "有料プランは¥680〜。" : "Full books from ¥680."}</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-bleed curved bookshelf stage — stretches edge-to-edge just like /shelf/[shareUuid] */}
        <div className="omoide-hero-shelf">
          <div className="omoide-hero-shelf-cue" aria-hidden="true">
            <span className="omoide-hero-live-badge">
              <span className="omoide-hero-live-dot" />
              <span>LIVE ARCHIVE</span>
            </span>
            <span className="omoide-hero-cue-sep" />
            <span className="omoide-hero-cue-text">
              {ja
                ? "実際の本棚プレビュー — 表紙を押してそのまま試し読みできます"
                : "LIVE SHELF PREVIEW — CLICK ANY COVER TO OPEN AND READ IN PLACE"}
            </span>
          </div>
          <LandingShelfArchive
            books={heroBooks(lang)}
            locale={lang}
            shelfName={ja ? "見本の本棚" : "Sample shelf"}
            autoAdvanceMs={autoFlip ? 2800 : undefined}
            className="omoide-hero-archive"
          />
        </div>
      </section>

      <HowItWorks copy={copy} />
      <InterviewDemo copy={copy} />
      <ShelfSection copy={copy} />
      <StylesSection copy={copy} />
      <PlanPicker copy={copy} ctaHref={SHELF_NEW_HREF} />
      <ShareSection copy={copy} />
      {/* Testimonials are withheld until real, consented customer quotes and
          measured stats exist (review 2026-09-23). */}
      <Faq copy={copy} />
      <CtaBand copy={copy} variant="warm" primaryHref={SHELF_NEW_HREF} />
      <Footer copy={copy} />
    </div>
  );
}
