"use client";

import PrintedArt from "../../PrintedArt";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "./copy";
import { sceneUrl } from "./sceneUrl";
import scenes from "./layers.json";
import { SHELF_NEW_HREF } from "./Nav";
import { useReducedMotion } from "./useReducedMotion";
import type { MemoryStage } from "./memoryStage";

export const chapters = {
  ja: [
    ["卒業", "卒業式の朝、最後に座った席は窓側でしたか。"],
    ["旅立ち", "家を出た朝、駅まで誰が送ってくれましたか。"],
    ["働く", "初任給で、何を買いましたか。"],
    ["家族", "玄関の靴が一足増えた日のこと、覚えていますか。"],
    ["転機", "仕事を辞めようか迷った夜、誰に電話しましたか。"],
    ["帰郷", "久しぶりに帰った日、台所からどんな匂いがしましたか。"],
    ["再会", "乾杯の前に、昔のあだ名で呼んでくれたのは誰ですか。"],
    ["一冊の本", "あの日から今日までを、どんな題名で綴りますか。"],
  ],
  en: [
    ["Graduation", "On graduation day, was your desk by the window?"],
    ["Leaving", "Who saw you off at the station that morning?"],
    ["Work", "What did you buy with your first paycheck?"],
    ["Family", "When did another pair of shoes appear at the door?"],
    ["A change", "Who did you call the night you thought of quitting?"],
    ["Home", "When you came home, what was cooking in the kitchen?"],
    ["Reunion", "Who called you by your old nickname before the toast?"],
    ["Your book", "What title would you give the years in between?"],
  ],
};

export function ReunionCover({ lang }: { lang: Locale }) {
  return (
    <div className="shelf-binding reunion-cover">
      <PrintedArt cover src={sceneUrl(1)} alt="" />
      <div className="shelf-binding__label">
        <p className="shelf-binding__brand">{lang === "ja" ? "おもいだな" : "Omoidana"}</p>
        <p className="shelf-binding__title">{lang === "ja" ? "卒業から、今日まで。" : "Since Graduation"}</p>
      </div>
    </div>
  );
}

export function MemoryJourney({ lang, filmLink = false }: { lang: Locale; filmLink?: boolean }) {
  const ja = lang === "ja";
  const list = chapters[lang];
  const track = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [chapter, setChapter] = useState(0);
  const [intro, setIntro] = useState(true);
  const [still, setStill] = useState(false);
  const last = list.length - 1;

  useEffect(() => {
    const root = track.current!;
    const panel = frame.current!;
    let renderer: MemoryStage | undefined;
    let disposed = false;
    let raf = 0;
    const fallback = () => {
      renderer?.dispose();
      renderer = undefined;
      if (!disposed) setStill(true);
    };
    const draw = () => {
      raf = 0;
      const rect = root.getBoundingClientRect();
      const height = panel.offsetHeight;
      if (rect.bottom < 0 || rect.top > height) return;
      const t = Math.max(
        0,
        Math.min(list.length - 0.001, (-rect.top / Math.max(1, rect.height - height)) * list.length),
      );
      const index = Math.floor(t);
      panel.style.setProperty("--focus", 100 * scenes[index].focus + "%");
      setChapter(index);
      setIntro(t < 0.26);
      panel.style.setProperty("--progress", String((t + 0.15) / (list.length + 0.15)));
      try {
        renderer?.draw(index, t - index);
      } catch {
        fallback();
      }
    };
    const request = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    draw();
    if (!reduced && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStill(false);
      import("./memoryStage")
        .then(({ createStage }) => {
          if (disposed) return;
          renderer = createStage(panel, request, fallback);
          request();
        })
        .catch(fallback);
    }
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      renderer?.dispose();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
    };
  }, [reduced, list]);

  function jump(i: number) {
    const root = track.current!;
    const step = (root.offsetHeight - frame.current!.offsetHeight) / list.length;
    // A few pixels into the chapter avoids rounding back into the previous page.
    const destination = i === last ? i + 0.94 : i === 0 ? 0 : i + 0.06;
    window.scrollBy({ top: root.getBoundingClientRect().top + step * destination, behavior: "instant" });
  }

  return (
    <section
      className="memory-track"
      ref={track}
      aria-label={ja ? "卒業から再会までの八場面" : "Eight scenes from graduation to reunion"}
    >
      <div className="memory-frame" ref={frame} data-static={reduced || still} data-last={chapter === last}>
        <img className="memory-still" src={sceneUrl(chapter + 1)} fetchPriority="high" alt="" />
        <div className="memory-shade" />
        <div className="memory-board" aria-hidden="true">
          <ReunionCover lang={lang} />
        </div>
        <div className="memory-lead" hidden={!intro}>
          <h1>
            {ja ? (
              <>
                卒業から、再会まで。
                <br />
                あなたの歩みを、一冊に。
              </>
            ) : (
              <>
                From graduation
                <br />
                to reunion.
              </>
            )}
          </h1>
          <p>
            {ja ? (
              <>
                あれから何をしていた？
                <br />
                ５つの質問に答えて、近況を絵本に。
              </>
            ) : (
              <>
                What have you been up to?
                <br />
                Turn five answers into a picture book.
              </>
            )}
          </p>
          <a className="memory-start" href={SHELF_NEW_HREF}>
            {ja ? "無料で本棚をつくる" : "Start your shelf — free"} <span aria-hidden="true">⟶</span>
          </a>
          {filmLink && (
            <a className="memory-film-link" href="#film">
              <span aria-hidden="true">▶</span>
              {ja ? "45秒の紹介動画" : "Watch the 45s film"}
            </a>
          )}
        </div>
        <div className="memory-question" hidden={intro} aria-live="polite">
          <p>{list[chapter][1]}</p>
        </div>
        <div className="memory-footer">
          <div className="memory-current">
            <i>0{chapter + 1}</i> {list[chapter][0]}
          </div>
          <nav aria-label={ja ? "場面を選ぶ" : "Choose a scene"} className="memory-timeline">
            {list.map(([label], i) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                aria-current={i === chapter ? "step" : undefined}
                onClick={() => jump(i)}
              >
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <a href="#how" className="memory-skip">
            {ja ? "つくりかたへ" : "Skip to how it works"} <span aria-hidden="true">↓</span>
          </a>
        </div>
        <button
          type="button"
          hidden={chapter === last}
          className="memory-scroll"
          onClick={() => jump(chapter + 1)}
        >
          {ja ? "スクロールで記憶をたどる" : "Scroll through the years"} <span aria-hidden="true">↓</span>
        </button>
      </div>
    </section>
  );
}
