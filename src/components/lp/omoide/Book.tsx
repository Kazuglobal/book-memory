"use client";

// Page-flip picture book component.
// Renders an open book with stacked leaves. Each leaf has a front (right page)
// and back (left page once flipped). Click leaf or use arrows to navigate.
// Ported from the Claude Design handoff (components/book.jsx).

import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
import type { Locale } from "./copy";

type SamplePage =
  | { kind: "cover"; title: string; subtitle: string; author: string; img?: string; style?: string }
  | {
      kind: "spread";
      lTxt?: string;
      lIllo?: string;
      lImg?: string;
      rTxt?: string;
      rIllo?: string;
      rImg?: string;
      style?: string;
    }
  | { kind: "back"; title: string; line: string; style?: string };

// "Where everyone is now" — life-update illustrations from
// scripts/generate-lp-book-images.mjs (reused from the shelf scene set).
const COVERS_DIR = "/lp/covers/life";
const BOOK_IMG = {
  cover: `${COVERS_DIR}/classA-bakery-morning.webp`,
  nurse: `${COVERS_DIR}/featured-nurse-dawn.webp`,
  ramen: `${COVERS_DIR}/featured-ramen-shop.webp`,
  nursery: `${COVERS_DIR}/featured-nursery-teacher.webp`,
  programmer: `${COVERS_DIR}/featured-programmer-night.webp`,
  flowershop: `${COVERS_DIR}/featured-flower-shop.webp`,
};

// Storybook content for the demo: "あの教室のみんなは、今" — a reunion picture
// book that reveals what each old classmate is up to today.
const SAMPLE_PAGES_JA: SamplePage[] = [
  { kind: "cover", title: "あの教室のみんなは、今", subtitle: "2026年・同窓会の前に", author: "ユキ・ナオ・ミカ・ケン・サキ", img: BOOK_IMG.cover },
  { kind: "spread", lTxt: "来月は、十年ぶりの同窓会。あの頃の仲間は、今どこで何をしているんだろう。", rIllo: "夜勤明けのナースステーション", rImg: BOOK_IMG.nurse },
  { kind: "spread", lIllo: "湯気の向こうの厨房", lImg: BOOK_IMG.ramen, rTxt: "ユキは今、夜勤明けの看護師。ナオは三代目として、父の味を継いだラーメン屋の店主になっていた。" },
  { kind: "spread", lTxt: "ミカは保育士になって、毎日子どもたちと園庭を走りまわっている。ケンは画面の向こうでコードを書く、夜型のエンジニアに。", rIllo: "園庭でのひととき", rImg: BOOK_IMG.nursery },
  { kind: "spread", lIllo: "モニターの灯り", lImg: BOOK_IMG.programmer, rTxt: "サキは小さな花屋をオープンしたばかり。「今度の同窓会には、お祝いの花を持っていくね」と書いてあった。" },
  { kind: "spread", lTxt: "知らなかった「今」が、絵本になって届く。会場で会ったとき、もう話したいことだらけだ。", rIllo: "開店前の花屋", rImg: BOOK_IMG.flowershop },
  { kind: "back", title: "つづきは、当日に", line: "あの頃の仲間の「今」を知って、再会はもっと話したいことだらけになる。" },
];

const SAMPLE_PAGES_EN: SamplePage[] = [
  { kind: "cover", title: "Where Everyone Is Now", subtitle: "Before the reunion, 2026", author: "Yuki, Nao, Mika, Ken, Saki", img: BOOK_IMG.cover },
  { kind: "spread", lTxt: "Next month: our 10-year reunion. I wonder where everyone ended up, and what they're doing now.", rIllo: "Nurses' station at dawn", rImg: BOOK_IMG.nurse },
  { kind: "spread", lIllo: "Steam over the kitchen", lImg: BOOK_IMG.ramen, rTxt: "Yuki's a nurse now, just off a night shift. Nao took over his father's ramen shop as the third-generation owner." },
  { kind: "spread", lTxt: "Mika became a nursery teacher, chasing kids around the playground every day. Ken codes through the night now, a screen-lit engineer.", rIllo: "A morning in the schoolyard", rImg: BOOK_IMG.nursery },
  { kind: "spread", lIllo: "Glow of the monitor", lImg: BOOK_IMG.programmer, rTxt: "Saki just opened a tiny flower shop. \"I'll bring flowers to the reunion,\" she wrote." },
  { kind: "spread", lTxt: "Everyone's \"now\" arrives as a picture book before we even meet. By the time we're face to face, there's already so much to talk about.", rIllo: "Before opening", rImg: BOOK_IMG.flowershop },
  { kind: "back", title: "To be continued, in person", line: "Knowing everyone's \"now\" means there's even more to talk about when we finally meet again." },
];

function getSamplePages(locale: Locale, style: string): SamplePage[] {
  const base = locale === "en" ? SAMPLE_PAGES_EN : SAMPLE_PAGES_JA;
  return base.map((p) => ({ ...p, style }));
}

function CoverFace({
  page,
  accent,
  brand,
}: {
  page: Extract<SamplePage, { kind: "cover" }>;
  accent?: string;
  brand: string;
}) {
  return (
    <div
      className="paper-tex"
      style={{
        width: "100%",
        height: "100%",
        padding: 22,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: `linear-gradient(160deg, ${accent || "var(--accent-soft)"}, var(--paper-2))`,
        color: "var(--ink)",
      }}
    >
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: ".2em", textTransform: "uppercase", opacity: 0.55 }}>
        {brand}
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 14 }}>
        {page.img ? (
          <img
            src={page.img}
            alt={page.title}
            style={{
              width: "70%",
              aspectRatio: "1.2/1",
              objectFit: "cover",
              borderRadius: 8,
              border: "1px solid rgba(31,27,22,.12)",
              alignSelf: "center",
              display: "block",
              boxShadow: "0 4px 14px -6px rgba(31,27,22,.35)",
            }}
          />
        ) : (
          <div
            style={{
              width: "70%",
              aspectRatio: "1.2/1",
              background: "repeating-linear-gradient(135deg, rgba(31,27,22,0.12) 0 1px, transparent 1px 8px), rgba(255,255,255,0.45)",
              borderRadius: 8,
              border: "1px solid rgba(31,27,22,.12)",
              alignSelf: "center",
            }}
          />
        )}
        <h3 style={{ fontFamily: "var(--font-display)", fontSize: 22, margin: 0, textAlign: "center" }}>{page.title}</h3>
        <div style={{ fontSize: 10, textAlign: "center", color: "var(--ink-3)", letterSpacing: ".05em" }}>{page.subtitle}</div>
      </div>
      <div style={{ fontSize: 10, textAlign: "center", color: "var(--ink-2)", fontFamily: "var(--font-display)" }}>{page.author}</div>
    </div>
  );
}

function SpreadHalf({
  side,
  content,
  pageNum,
  style,
}: {
  side: "left" | "right";
  content: { txt?: string; illo?: string; img?: string };
  pageNum: number;
  style?: string;
}) {
  const isText = !!content.txt;
  return (
    <div
      className="paper-tex"
      style={{
        width: "100%",
        height: "100%",
        padding: side === "left" ? "26px 18px 26px 26px" : "26px 26px 26px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 14,
        borderRight: side === "left" ? "1px solid rgba(31,27,22,.08)" : "none",
        borderLeft: side === "right" ? "1px solid rgba(31,27,22,.08)" : "none",
        position: "relative",
      }}
    >
      {isText ? (
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 11,
            lineHeight: 1.85,
            color: "var(--ink)",
            letterSpacing: ".02em",
            writingMode: "horizontal-tb",
            flex: 1,
            display: "flex",
            alignItems: "center",
          }}
        >
          {content.txt}
        </div>
      ) : (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
          {content.img ? (
            <img
              src={content.img}
              alt={content.illo ?? ""}
              style={{
                flex: 1,
                width: "100%",
                minHeight: 0,
                objectFit: "cover",
                borderRadius: 4,
                border: "1px solid rgba(31,27,22,.08)",
                display: "block",
              }}
            />
          ) : (
            <div
              style={{
                flex: 1,
                background: `repeating-linear-gradient(${side === "left" ? "135" : "45"}deg, rgba(31,27,22,0.06) 0 1px, transparent 1px 9px), var(--paper-2)`,
                borderRadius: 4,
                border: "1px solid rgba(31,27,22,.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--ink-3)",
                fontFamily: "var(--font-mono)",
                fontSize: 9,
                textAlign: "center",
                padding: 10,
              }}
            >
              {content.illo}
            </div>
          )}
          {style && (
            <div style={{ fontSize: 9, color: "var(--ink-3)", fontFamily: "var(--font-mono)", textAlign: side === "left" ? "right" : "left", opacity: 0.5 }}>
              {style}
            </div>
          )}
        </div>
      )}
      <div style={{ fontSize: 9, color: "var(--ink-3)", fontFamily: "var(--font-mono)", textAlign: side === "left" ? "left" : "right" }}>— {pageNum} —</div>
    </div>
  );
}

function BackFace({ page }: { page: Extract<SamplePage, { kind: "back" }> }) {
  return (
    <div
      className="paper-tex"
      style={{
        width: "100%",
        height: "100%",
        padding: 22,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 18,
        background: "var(--paper)",
      }}
    >
      <div style={{ width: 28, height: 1, background: "var(--ink)" }} />
      <h3 style={{ fontFamily: "var(--font-display)", fontSize: 20, margin: 0 }}>{page.title}</h3>
      <div style={{ width: 28, height: 1, background: "var(--ink)" }} />
      <div style={{ fontSize: 12, color: "var(--ink-2)", textAlign: "center", maxWidth: "75%", lineHeight: 1.7 }}>{page.line}</div>
    </div>
  );
}

interface Leaf {
  front: ReactNode;
  back: ReactNode | null;
}

function buildLeaves(
  pages: SamplePage[],
  accentColor: string | undefined,
  style: string,
  brand: string
): Leaf[] {
  const faces: ReactNode[] = [];
  pages.forEach((p, i) => {
    if (p.kind === "cover") {
      faces.push(<CoverFace page={p} accent={accentColor} brand={brand} />);
    } else if (p.kind === "back") {
      faces.push(<BackFace page={p} />);
    } else {
      faces.push(<SpreadHalf side="left" content={{ txt: p.lTxt, illo: p.lIllo, img: p.lImg }} pageNum={(i - 1) * 2 + 1} style={style} />);
      faces.push(<SpreadHalf side="right" content={{ txt: p.rTxt, illo: p.rIllo, img: p.rImg }} pageNum={(i - 1) * 2 + 2} style={style} />);
    }
  });
  const leaves: Leaf[] = [];
  for (let i = 0; i < faces.length; i += 2) {
    leaves.push({ front: faces[i], back: faces[i + 1] ?? null });
  }
  return leaves;
}

export interface BookProps {
  width?: number;
  height?: number;
  locale?: Locale;
  accentColor?: string;
  style?: string;
  autoFlip?: boolean;
  controls?: boolean;
  initialLeaf?: number;
}

export function Book({
  width = 540,
  height = 360,
  locale = "ja",
  accentColor,
  style,
  autoFlip = false,
  controls = true,
  initialLeaf = 0,
}: BookProps) {
  // The style tag printed on the sample pages: bilingual in Japanese, English only
  // for English readers.
  const styleTag = style ?? (locale === "en" ? "Watercolor" : "Watercolor / 水彩");
  const pages = useMemo(() => getSamplePages(locale, styleTag), [locale, styleTag]);
  const brand = locale === "en" ? "Omoidana" : "おもいだな";
  const leaves = useMemo(
    () => buildLeaves(pages, accentColor, styleTag, brand),
    [pages, accentColor, styleTag, brand]
  );
  const [flipped, setFlipped] = useState(initialLeaf);
  const max = leaves.length;

  const next = useCallback(() => setFlipped((f) => Math.min(f + 1, max)), [max]);
  const prev = useCallback(() => setFlipped((f) => Math.max(f - 1, 0)), []);

  const reducedMotion = useReducedMotion();

  useEffect(() => {
    // 「動きを減らす」設定では勝手にめくらない。
    if (!autoFlip || reducedMotion) return;
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (!alive) return;
      setFlipped((f) => (f >= max ? 0 : f + 1));
      t = setTimeout(tick, 2400);
    };
    t = setTimeout(tick, 1600);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [autoFlip, max, reducedMotion]);

  return (
    <div className="book-stage" style={{ width: "100%", maxWidth: width, aspectRatio: `${width} / ${height}`, position: "relative" }}>
      {controls && (
        <>
          <button className="book-nav prev" onClick={prev} disabled={flipped === 0} aria-label={locale === "ja" ? "前のページ" : "Previous page"}>
            ‹
          </button>
          <button className="book-nav next" onClick={next} disabled={flipped === max} aria-label={locale === "ja" ? "次のページ" : "Next page"}>
            ›
          </button>
        </>
      )}
      <div className="book-spread" style={{ width: "100%", height: "100%" }}>
        {leaves.map((leaf, i) => {
          const isFlipped = i < flipped;
          const z = isFlipped ? i + 1 : leaves.length - i;
          return (
            <div
              key={i}
              className={"book-leaf" + (isFlipped ? " flipped" : "")}
              style={{ zIndex: z }}
              onClick={() => {
                if (isFlipped) prev();
                else next();
              }}
            >
              <div className="book-leaf-face front">{leaf.front}</div>
              {leaf.back && <div className="book-leaf-face back">{leaf.back}</div>}
              <div className="corner-curl" />
            </div>
          );
        })}
      </div>
      {controls && (
        <div style={{ position: "absolute", bottom: -34, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 0 }}>
          {leaves.map((_, i) => (
            <button
              key={i}
              onClick={() => setFlipped(i)}
              // A 24px target (WCAG 2.5.8) that still draws the 6px dot: the
              // padding is clickable, the background is clipped to the content box.
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                padding: 9,
                border: 0,
                cursor: "pointer",
                backgroundColor: i < flipped ? "var(--cobalt)" : "var(--line)",
                backgroundClip: "content-box",
                transition: "background-color .15s",
              }}
              aria-label={locale === "ja" ? `見開き${i + 1}へ` : `Go to spread ${i + 1}`}
              aria-pressed={flipped === i}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// A compact "stack of books" decoration — three books fanned
export function BookStack({ accent }: { accent?: string }) {
  return (
    <div style={{ position: "relative", width: 220, height: 280 }}>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: i * 18,
            top: i * 8,
            width: 170,
            height: 220,
            background:
              i === 1 ? "var(--paper)" : i === 0 ? `color-mix(in oklab, ${accent || "var(--accent)"} 30%, var(--paper))` : "var(--paper-2)",
            borderRadius: "3px 8px 8px 3px",
            boxShadow: "var(--shadow-2)",
            transform: `rotate(${-4 + i * 4}deg)`,
            border: "1px solid rgba(31,27,22,.08)",
            padding: 14,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ width: "70%", aspectRatio: "1.1/1", background: "repeating-linear-gradient(135deg, rgba(31,27,22,0.08) 0 1px, transparent 1px 7px)", borderRadius: 4 }} />
          <div>
            <div style={{ height: 8, background: "rgba(31,27,22,.15)", borderRadius: 2, marginBottom: 4 }} />
            <div style={{ height: 6, background: "rgba(31,27,22,.10)", borderRadius: 2, width: "60%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// Tiny picture-book avatar — used as the AI chat speaker icon.
export function EhonAvatar({ size = 28, accent = "var(--accent)" }: { size?: number; accent?: string }) {
  const styleProp: CSSProperties = { flexShrink: 0, display: "block" };
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" style={styleProp}>
      <rect width="28" height="28" rx="5" fill={accent} />
      <rect x="5" y="3.5" width="18" height="21" rx="1.8" fill="#fff" />
      <rect x="5" y="3.5" width="2.6" height="21" fill="rgba(0,0,0,.25)" />
      <rect x="8.5" y="6" width="11.5" height="8.5" rx="1" fill={accent} opacity="0.55" />
      <circle cx="11" cy="10" r="1.4" fill="#fff" opacity="0.75" />
      <line x1="8.5" y1="17" x2="20" y2="17" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
      <line x1="8.5" y1="20" x2="16.5" y2="20" stroke={accent} strokeWidth="1.1" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}
