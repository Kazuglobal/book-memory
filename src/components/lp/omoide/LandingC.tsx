"use client";

// Variant C · Storybook Shelf — the production landing page composition.
// Ported from the Claude Design handoff (components/lp-variants.jsx → LP_C).

import { useState } from "react";
import { type Locale, OMOIDE_COPY } from "./copy";
import { LPNav, SHELF_NEW_HREF } from "./Nav";
import { Bookshelf } from "./Bookshelf";
import { HowItWorks, StylesSection, CtaBand, Footer } from "./Sections";
import { InterviewDemo } from "./InterviewDemo";
import { ShelfSection } from "./ShelfScene";
import { PlanPicker } from "./Pricing";
import { ShareSection } from "./Share";
import { Faq } from "./Faq";
import { HeroLottie } from "./HeroLottie";

const SAMPLE_HREF = "#share";

export function LandingC({ initialLang = "ja", autoFlip = true }: { initialLang?: Locale; autoFlip?: boolean }) {
  const [lang, setLang] = useState<Locale>(initialLang);
  const copy = OMOIDE_COPY[lang];
  const ja = lang === "ja";

  return (
    <div className="omoide omoide-root" data-screen-label="C · Storybook Shelf" style={{ background: "var(--paper)" }}>
      <LPNav copy={copy} lang={lang} setLang={setLang} />

      <section className="omoide-pad omoide-hero-section" style={{ padding: "20px 56px 40px", position: "relative" }}>
        <div className="omoide-hero-inner" style={{ maxWidth: 1180, margin: "0 auto", textAlign: "center", padding: "12px 40px 0", position: "relative" }}>
          <HeroLottie size={172} className="omoide-hero-lottie" />
          <div className="omoide-hero-pill" style={{ display: "inline-block", marginBottom: 8, fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 14, color: "var(--ink-3)" }}>
            <span style={{ borderTop: "1px solid var(--ink-3)", borderBottom: "1px solid var(--ink-3)", padding: "8px 16px" }}>{ja ? "あの頃は、そして今は" : "The years between, finally written down"}</span>
          </div>
          <h1 className="omoide-h1" style={{ fontSize: 56, margin: "0 0 10px", lineHeight: 1.15, fontStyle: "italic", fontWeight: 500 }}>
            {copy.hero.h1C[0]}
            <br />
            <span style={{ color: "var(--accent)", whiteSpace: ja ? "nowrap" : "normal" }}>{copy.hero.h1C[1]}</span>
          </h1>
          <p className="omoide-hero-sub" style={{ fontSize: 15, color: "var(--ink-2)", maxWidth: 560, margin: "0 auto 12px", lineHeight: 1.6 }}>{copy.hero.sub}</p>
          <div style={{ display: "inline-flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
            <a className="btn btn-accent" href={SHELF_NEW_HREF} style={{ textDecoration: "none" }}>
              {copy.hero.ctaPrimary} →
            </a>
            <a className="btn btn-ghost" href={SAMPLE_HREF} style={{ textDecoration: "none" }}>
              {copy.hero.ctaSecondary}
            </a>
          </div>
          <p className="omoide-hero-microcopy" style={{ fontSize: 13, color: "var(--ink-3)", margin: "12px auto 0", maxWidth: 540, lineHeight: 1.6 }}>
            {copy.hero.microcopy}
          </p>
          <p className="omoide-hero-pricenote" style={{ fontSize: 12.5, color: "var(--ink-3)", margin: "4px auto 0", maxWidth: 540, lineHeight: 1.6 }}>
            {ja
              ? "本棚づくりとインタビューは無料。絵本の完成には有料プラン（¥1,280〜）が必要です。"
              : "Creating a shelf and the interview are free. Completing a book needs a paid plan (from ¥1,280)."}
          </p>
        </div>

        <Bookshelf lang={lang} autoFlip={autoFlip} />
      </section>

      <HowItWorks copy={copy} />
      <InterviewDemo copy={copy} />
      <ShelfSection copy={copy} />
      <StylesSection copy={copy} />
      <PlanPicker copy={copy} ctaHref={SHELF_NEW_HREF} />
      <ShareSection copy={copy} />
      {/* Testimonials are withheld until real, consented customer quotes and
          measured stats exist (review 2026-09-23). The placeholder copy (named
          quotes, "1,284 books", "4.8★") must not ship: unverifiable reviews and
          numbers risk 景品表示法 (優良誤認) / stealth-marketing violations. */}
      <Faq copy={copy} />
      <CtaBand copy={copy} variant="warm" primaryHref={SHELF_NEW_HREF} />
      <Footer copy={copy} />
    </div>
  );
}
