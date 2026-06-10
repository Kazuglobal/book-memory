"use client";

// Page-flip picture book component.
// Renders an open book with stacked leaves. Each leaf has a front (right page)
// and back (left page once flipped). Click leaf or use arrows to navigate.
// Ported from the Claude Design handoff (components/book.jsx).

import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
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

// Generated with scripts/generate-lp-book-images.mjs (OpenAI gpt-image-2).
const BOOK_IMG = {
  cover: "/lp/book/cover.webp",
  p1: "/lp/book/page-01.webp",
  p2: "/lp/book/page-02.webp",
  p3: "/lp/book/page-03.webp",
  p4: "/lp/book/page-04.webp",
  p5: "/lp/book/page-05.webp",
};

// Storybook content for the demo: "屋上の犬" — the rescued dog story
const SAMPLE_PAGES_JA: SamplePage[] = [
  { kind: "cover", title: "屋上のしばいぬ", subtitle: "1998年・秋の文化祭", author: "ユキ・ナオ・ミカ", img: BOOK_IMG.cover },
  { kind: "spread", lTxt: "もう何年も前のこと。学校の文化祭はじまりの朝、屋上の倉庫のうしろから、ちいさな鳴き声がきこえてきた。", rIllo: "茶色の柴犬と倉庫", rImg: BOOK_IMG.p1 },
  { kind: "spread", lIllo: "ふたりの女の子・屋上", lImg: BOOK_IMG.p2, rTxt: "そっとのぞくと、首にきいろのバンダナを巻いた茶色のしばいぬが、ぶるぶるふるえていた。「だれの犬だろう」と、ふたりは顔を見あわせた。" },
  { kind: "spread", lTxt: "ミカが家から持ってきたパンを、しばいぬはこわごわ食べた。ユキは自分のジャージで犬の背中をくるんでやった。", rIllo: "パンとジャージ", rImg: BOOK_IMG.p3 },
  { kind: "spread", lIllo: "校内放送のスピーカー", lImg: BOOK_IMG.p4, rTxt: "「迷子の犬をあずかっています」と、ナオが放送室から呼びかけた。文化祭のざわめきの中、その声だけがすこし、ふるえていた。" },
  { kind: "spread", lTxt: "夕方、犬を引きとりにきたのは、ユキのおばあちゃんだった。きいろのバンダナは、おばあちゃんがあげたものだったのだ。", rIllo: "おばあちゃんと犬・夕焼け", rImg: BOOK_IMG.p5 },
  { kind: "back", title: "おしまい", line: "あの日のしばいぬは、今もまだ、おばあちゃんの家にいる。" },
];

const SAMPLE_PAGES_EN: SamplePage[] = [
  { kind: "cover", title: "The Rooftop Shiba", subtitle: "Autumn 1998, School Festival", author: "Yuki, Nao, Mika", img: BOOK_IMG.cover },
  { kind: "spread", lTxt: "Long ago, on the morning the school festival began, a small whimper came from behind the rooftop storage shed.", rIllo: "Brown shiba & shed", rImg: BOOK_IMG.p1 },
  { kind: "spread", lIllo: "Two girls on rooftop", lImg: BOOK_IMG.p2, rTxt: "We peeked in. A brown shiba with a yellow bandana around its neck was shivering. \"Whose dog is this?\" we whispered to each other." },
  { kind: "spread", lTxt: "Mika offered the bread she'd brought from home. The shiba ate it nervously. Yuki wrapped her track jacket around its back.", rIllo: "Bread & jacket", rImg: BOOK_IMG.p3 },
  { kind: "spread", lIllo: "School PA speaker", lImg: BOOK_IMG.p4, rTxt: "\"We have a lost dog at the rooftop,\" Nao announced from the broadcast room. In the festival's hum, her voice trembled, just a little." },
  { kind: "spread", lTxt: "By evening, it was Yuki's grandmother who came to pick the dog up. The yellow bandana — it turned out — had been her gift.", rIllo: "Grandma & dog · sunset", rImg: BOOK_IMG.p5 },
  { kind: "back", title: "The End", line: "That same shiba still lives at Yuki's grandmother's house." },
];

function getSamplePages(locale: Locale, style: string): SamplePage[] {
  const base = locale === "en" ? SAMPLE_PAGES_EN : SAMPLE_PAGES_JA;
  return base.map((p) => ({ ...p, style }));
}

function CoverFace({ page, accent }: { page: Extract<SamplePage, { kind: "cover" }>; accent?: string }) {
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
        omoide · ehon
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
            fontSize: 14,
            lineHeight: 1.9,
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

function buildLeaves(pages: SamplePage[], accentColor: string | undefined, style: string): Leaf[] {
  const faces: ReactNode[] = [];
  pages.forEach((p, i) => {
    if (p.kind === "cover") {
      faces.push(<CoverFace page={p} accent={accentColor} />);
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
  style = "Watercolor / 水彩",
  autoFlip = false,
  controls = true,
  initialLeaf = 0,
}: BookProps) {
  const pages = useMemo(() => getSamplePages(locale, style), [locale, style]);
  const leaves = useMemo(() => buildLeaves(pages, accentColor, style), [pages, accentColor, style]);
  const [flipped, setFlipped] = useState(initialLeaf);
  const max = leaves.length;

  const next = useCallback(() => setFlipped((f) => Math.min(f + 1, max)), [max]);
  const prev = useCallback(() => setFlipped((f) => Math.max(f - 1, 0)), []);

  useEffect(() => {
    if (!autoFlip) return;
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
  }, [autoFlip, max]);

  return (
    <div className="book-stage" style={{ width: "100%", maxWidth: width, aspectRatio: `${width} / ${height}`, position: "relative" }}>
      {controls && (
        <>
          <button className="book-nav prev" onClick={prev} disabled={flipped === 0} aria-label="前のページ">
            ‹
          </button>
          <button className="book-nav next" onClick={next} disabled={flipped === max} aria-label="次のページ">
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
        <div style={{ position: "absolute", bottom: -28, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 6 }}>
          {leaves.map((_, i) => (
            <button
              key={i}
              onClick={() => setFlipped(i)}
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                padding: 0,
                border: 0,
                cursor: "pointer",
                background: i < flipped ? "var(--ink)" : "var(--line)",
                transition: "background .15s",
              }}
              aria-label={`leaf ${i}`}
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
