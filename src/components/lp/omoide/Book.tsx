"use client";

// Page-flip picture book component.
// Renders an open book with stacked leaves. Each leaf has a front (right page)
// and back (left page once flipped). Click leaf or use arrows to navigate.
// Ported from the Claude Design handoff (components/book.jsx).

import PrintedArt from "../../PrintedArt";
import { type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildMesh } from "../../TurningLeaf";
import { easePageTurn, paintLeaf } from "./sampleTurn";
import { sceneUrl } from "./sceneUrl";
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

// Fictional copy for the same photo sequence as the opening, in reading order.
const SAMPLE_PAGES_JA: SamplePage[] = [
  { kind: "cover", title: "卒業から、今日まで。", subtitle: "", author: "見本", img: sceneUrl(1) },
  { kind: "spread", lTxt: "卒業式が終わっても、しばらく窓際の席に座っていた。", rIllo: "教室の机の上の卒業証書", rImg: sceneUrl(1) },
  { kind: "spread", lIllo: "朝のホームと鞄", lImg: sceneUrl(2), rTxt: "東京へ発つ朝。駅まで父が持ってくれた鞄は、思ったより重かった。" },
  { kind: "spread", lTxt: "出版社の机には、いつも飲みかけのコーヒー。気づけば、また終電だ。", rIllo: "初めての机", rImg: sceneUrl(3) },
  { kind: "spread", lIllo: "実家の台所", lImg: sceneUrl(6), rTxt: "父のパン屋を継いで五年。いまは朝四時に、私が台所の明かりをつける。" },
  { kind: "spread", lTxt: "「明日の朝、店に寄るよ」。乾杯の前に、もう次の約束ができた。", rIllo: "同窓会の乾杯", rImg: sceneUrl(7) },
  { kind: "back", title: "おしまい", line: "卒業から、今日まで。" },
];
const SAMPLE_PAGES_EN: SamplePage[] = [
  { kind: "cover", title: "Since Graduation", subtitle: "", author: "Sample", img: sceneUrl(1) },
  { kind: "spread", lTxt: "After graduation, I sat by the window for a while.", rIllo: "A diploma on a school desk", rImg: sceneUrl(1) },
  { kind: "spread", lIllo: "Bag at the station", lImg: sceneUrl(2), rTxt: "Dad carried my bag to the station. I never knew how heavy it was until he handed it back." },
  { kind: "spread", lTxt: "In Tokyo I worked in publishing. Half a cup of coffee left on my desk. The last train home, again.", rIllo: "My first desk", rImg: sceneUrl(3) },
  { kind: "spread", lIllo: "Kitchen at home", lImg: sceneUrl(6), rTxt: "Five years since I took over Dad’s bakery. Now I turn the kitchen lights on at four." },
  { kind: "spread", lTxt: "“I’ll drop in tomorrow.” Before the first toast, we already had plans to meet again.", rIllo: "Raising a glass", rImg: sceneUrl(7) },
  { kind: "back", title: "The end", line: "Since Graduation" },
];

function getSamplePages(locale: Locale, style: string): SamplePage[] {
  const base = locale === "en" ? SAMPLE_PAGES_EN : SAMPLE_PAGES_JA;
  return base.map((p) => ({ ...p, style }));
}

function CoverFace({
  page, brand,
}: {
  page: Extract<SamplePage, { kind: "cover" }>;
  accent?: string;
  brand: string;
}) {
  return (
    <div className="shelf-binding" style={{ width: "100%", height: "100%" }}>
      {page.img && <PrintedArt cover src={page.img} alt="" loading="lazy" />}
      <div className="shelf-binding__label">
        <p className="shelf-binding__brand">{brand}</p>
        <p className="shelf-binding__title">{page.title}</p>
        <p className="shelf-binding__author">{page.author}</p>
      </div>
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
      className={isText ? "paper-tex sample-text" : "paper-tex sample-art"}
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
            fontSize: "clamp(11px, 2.75cqw, 17px)",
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
        <div className="sample-plate">
          {content.img ? (
            <PrintedArt src={content.img} alt={content.illo ?? ""} loading="lazy" />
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

function MovingPage({ leaf, board, forward, done }: {
  leaf: Leaf;
  board: boolean;
  forward: boolean;
  done: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const segments = board ? 1 : 9;
  const anchor = forward ? "left" : "right";
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    let frame: number;
    const start = performance.now();
    const tick = (time: number) => {
      const t = Math.min(1, Math.max(0, (time - start) / 900));
      paintLeaf(node, easePageTurn(t), {
        direction: forward ? -1 : 1, segments, bendMaxDeg: board ? 0 : 54,
        liftPx: 3, fade: false, durationMs: 900,
      });
      if (t < 1) frame = requestAnimationFrame(tick);
      else done();
    };
    tick(start);
    return () => cancelAnimationFrame(frame);
  }, [board, done, forward, segments]);

  const face = (content: ReactNode) => <div className="book-leaf-face">{content}</div>;
  return (
    <div aria-hidden="true" ref={ref}
      className={`sample-turn-overlay sample-turn-overlay--${forward ? "right" : "left"} sample-turn-overlay--anchor-${anchor}`}>
      {buildMesh(segments, anchor, face(forward ? leaf.front : leaf.back), face(forward ? leaf.back : leaf.front))}
    </div>
  );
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
  style = "",
  autoFlip = false,
  controls = true,
  initialLeaf = 0,
}: BookProps) {
  const pages = useMemo(() => getSamplePages(locale, style), [locale, style]);
  const brand = locale === "en" ? "Omoidana" : "おもいだな";
  const leaves = useMemo(
    () => buildLeaves(pages, accentColor, style, brand),
    [pages, accentColor, style, brand]
  );
  const [flipped, setFlipped] = useState(initialLeaf);
  const max = leaves.length;

  const reducedMotion = useReducedMotion();
  const [moving, setMoving] = useState<{ index: number; forward: boolean } | null>(null);
  const finishTurn = useCallback(() => setMoving(null), []);
  const go = (target: number) => {
    if (target === flipped || target < 0 || target > max) return;
    setMoving(reducedMotion || Math.abs(target - flipped) > 1
      ? null
      : { index: Math.min(target, flipped), forward: target > flipped });
    setFlipped(target);
  };
  const next = () => go(flipped + 1);
  const prev = () => go(flipped - 1);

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
    <div className="book-stage" data-closed={flipped === 0 ? "front" : flipped === max ? "back" : undefined} style={{ width: "100%", maxWidth: width, aspectRatio: `${width} / ${height}`, position: "relative" }}>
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
              style={{ zIndex: z, visibility: moving?.index === i && !reducedMotion ? "hidden" : undefined }}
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
        {moving && !reducedMotion && (
          <MovingPage key={moving.index + String(moving.forward)}
            leaf={leaves[moving.index]} board={moving.index === 0 || moving.index === max - 1}
            forward={moving.forward} done={finishTurn} />
        )}
      </div>
      {controls && (
        <div style={{ position: "absolute", bottom: -34, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 0 }}>
          {leaves.map((_, i) => (
            <button
              key={i}
              onClick={() => go(i)}
              // A 24px target (WCAG 2.5.8) that still draws the 6px dot: the
              // padding is clickable, the background is clipped to the content box.
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                padding: 9,
                border: 0,
                cursor: "pointer",
                backgroundColor: i === Math.min(flipped, max - 1) ? "var(--cobalt)" : "var(--line)",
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
