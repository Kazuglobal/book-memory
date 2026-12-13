"use client";

import { ArchiveReveal } from "./ArchiveMotion";
import { useState } from "react";
import { type Locale, OMOIDE_COPY } from "./copy";
import { LPNav, SHELF_NEW_HREF } from "./Nav";
import { HowItWorks, StylesSection, Footer } from "./Sections";
import { InterviewDemo } from "./InterviewDemo";
import { MemoryJourney, ReunionCover } from "./MemoryJourney";
import { ReunionFilm } from "./ReunionFilm";
import { localizedPathname } from "@/lib/localeResolution";
import { ShelfScene } from "./ShelfScene";
import { PlanPicker } from "./Pricing";
import { ShareSection } from "./Share";
import { Faq } from "./Faq";
import { LandingShelfArchive } from "./LandingShelfArchive";
import { heroBooks } from "./sampleShelf";

export function LandingC({
  initialLang = "ja",
  autoFlip = false,
}: {
  initialLang?: Locale;
  autoFlip?: boolean;
}) {
  const [lang, setLang] = useState<Locale>(initialLang);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const copy = OMOIDE_COPY[lang];
  const ja = lang === "ja";

  return (
    <div className="omoide omoide-root reunion" lang={lang}>
      <LPNav copy={copy} lang={lang} setLang={setLang} variant="default" />
      <MemoryJourney lang={lang} filmLink />
      <ReunionFilm lang={lang} />
      <HowItWorks copy={copy} />
      <InterviewDemo copy={copy} />
      <section className="omoide-pad omoide-personalization" aria-labelledby="omoide-personalization-title">
        <ArchiveReveal className="omoide-personalization__inner">
          <h2 id="omoide-personalization-title">{copy.personalization.title}</h2>
          <div>
            <p>{copy.personalization.profile}</p>
            <p><strong>{copy.personalization.photos}</strong></p>
          </div>
        </ArchiveReveal>
      </section>
      <ShareSection copy={copy} />
      <section id="samples" className="omoide-hero-shelf">
        <p className="omoide-hero-shelf-cue">
          {ja ? "見本の本棚　／　表紙を選んで試し読み" : "Sample shelf · Select a book to read it"}
        </p>
        <LandingShelfArchive
          books={heroBooks(lang)}
          locale={lang}
          shelfName={ja ? "見本の本棚" : "Sample shelf"}
          autoAdvanceMs={autoFlip ? 2800 : undefined}
          className="omoide-hero-archive"
        />
      </section>
      <details
        id="shelf"
        className="reunion-classes"
        onToggle={(event) => setWorkshopOpen(event.currentTarget.open)}
      >
        <summary>
          {ja ? "クラス別の本棚と制作の流れを見る" : "Explore class shelves and the workshop demo"}
        </summary>
        <ShelfScene embedded locale={lang} paused={!workshopOpen} />
      </details>
      <StylesSection copy={copy} />
      <PlanPicker copy={copy} ctaHref={SHELF_NEW_HREF} />
      <Faq copy={copy} />
      <section className="reunion-invite">
        <ReunionCover lang={lang} />
        <div>
          <h2>
            {ja ? (
              <>
                同じ教室から始まった、違う人生。
                <br />
                あなたの人生も、一冊の本に。
              </>
            ) : (
              <>
                One classroom. Many lives.
                <br />
                Make a book of your own.
              </>
            )}
          </h2>
          <p>
            {ja
              ? "本棚をつくって、思い出すことから始めてみませんか。"
              : "Start with a shared shelf and a memory."}
          </p>
          <a className="memory-start" href={SHELF_NEW_HREF}>
            {ja ? "自分の物語をつくる" : "Start my story"} <span aria-hidden="true">⟶</span>
          </a>
          <a href={localizedPathname("/support", lang)}>{ja ? "作成について相談する" : "Contact support"}</a>
        </div>
      </section>
      <Footer copy={copy} />
    </div>
  );
}
