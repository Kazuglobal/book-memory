"use client";

// Shared bookshelf scene aligned to ShelfArchive: archival bookbinding workshop
// on the left, CoverFace-style miniature books landing in "Everyone's Books",
// and live curved ShelfArchive with class tabs below.

import { type CSSProperties, memo, useEffect, useState } from "react";
import type { Copy, Locale } from "./copy";
import { COVER_PALETTES } from "./CoverScene";
import { LandingShelfArchive } from "./LandingShelfArchive";
import { useReducedMotion } from "./useReducedMotion";
import { ArchiveEyebrow, ArchiveReveal } from "./ArchiveMotion";
import {
  classRows as selectClassRows,
  featuredBooks as selectFeaturedBooks,
  type BookData,
  type ClassRowData,
} from "./sampleShelf";

type Size = "sm" | "md" | "lg";

// Ink for the small subtitle / page count on a sample cover's page colour
// (COVER_PALETTES[i][2]); design-token-contrast.test.ts checks it on each.
export const COVER_META_INK = "rgba(31,27,22,.7)";

function BookCover({
  title,
  subtitle,
  paletteIdx = 0,
  pages,
  size = "md",
  cover,
  volume,
  locale = "ja",
  style = {},
}: {
  title: string;
  subtitle?: string;
  paletteIdx?: number;
  pages?: number | null;
  size?: Size;
  glow?: boolean;
  cover: string;
  volume?: string;
  locale?: Locale;
  style?: CSSProperties;
}) {
  const p = COVER_PALETTES[paletteIdx % COVER_PALETTES.length];
  const dims = {
    sm: { w: 112, h: 156, titleFs: 12, subFs: 9, pad: 7 },
    md: { w: 170, h: 238, titleFs: 14.5, subFs: 10, pad: 10 },
    lg: { w: 230, h: 320, titleFs: 18, subFs: 11, pad: 12 },
  }[size];
  const brand = locale === "en" ? "Omoidana" : "おもいだな";

  return (
    <div
      style={{
        width: dims.w,
        height: dims.h,
        borderRadius: 2,
        overflow: "hidden",
        position: "relative",
        flexShrink: 0,
        background: p[0],
        boxShadow: "0 20px 36px -22px rgba(20, 16, 10, 0.55), 0 2px 6px rgba(20, 16, 10, 0.12)",
        transition: "transform 0.35s var(--ease)",
        ...style,
      }}
    >
      <img
        src={cover}
        alt=""
        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
      />
      {/* Spine crease echoing CoverFace & ShelfArchive .cover::before */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: "0 auto 0 0",
          width: "7%",
          background: "linear-gradient(90deg, rgba(0,0,0,.3), rgba(255,255,255,.12) 42%, transparent)",
          pointerEvents: "none",
        }}
      />
      {volume && (
        <span
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            padding: "2px 6px",
            background: "var(--paper)",
            color: "var(--cobalt)",
            border: "1px solid var(--cobalt)",
            fontFamily: "var(--font-mono)",
            fontSize: 9.5,
            fontWeight: 600,
            letterSpacing: "0.1em",
            lineHeight: 1.25,
          }}
        >
          NO.{volume}
        </span>
      )}
      {/* White archival label echoing CoverFace .coverLabel */}
      <div
        style={{
          position: "absolute",
          left: "9%",
          right: "7%",
          bottom: "6%",
          padding: `${dims.pad * 0.75}px ${dims.pad * 0.85}px`,
          background: "var(--paper)",
          color: "var(--ink)",
          boxShadow: "0 6px 18px -10px rgba(20, 16, 10, 0.5)",
          display: "grid",
          gap: 2,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
          <span
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 8.5,
              fontWeight: 600,
              letterSpacing: "0.14em",
              color: "var(--cobalt)",
              textTransform: "uppercase",
            }}
          >
            {brand}
          </span>
          {pages != null && (
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 9,
                color: "var(--ink-3)",
                letterSpacing: "0.06em",
              }}
            >
              {pages}p
            </span>
          )}
        </div>
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: dims.titleFs,
            fontWeight: 700,
            lineHeight: 1.25,
            color: "var(--ink)",
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div
            style={{
              fontSize: dims.subFs,
              color: "var(--ink-3)",
              lineHeight: 1.3,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}

function AuthorChip({ name }: { name: string; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
      <span
        style={{
          width: 18,
          height: 18,
          borderRadius: 2,
          border: "1px solid var(--cobalt)",
          color: "var(--cobalt)",
          background: "var(--paper)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-display)",
          fontSize: 10,
          fontWeight: 700,
          flexShrink: 0,
        }}
      >
        {name[0]}
      </span>
      <span style={{ fontSize: 12, color: "var(--ink-2)", fontWeight: 500, letterSpacing: "0.04em" }}>
        {name}
      </span>
    </div>
  );
}

function EmptySlot({ size = "md", state = "empty" }: { size?: Size; state?: "empty" | "pulsing" }) {
  const dims = { sm: { w: 112, h: 156 }, md: { w: 170, h: 238 }, lg: { w: 230, h: 320 } }[size];
  return (
    <div
      style={{
        width: dims.w,
        height: dims.h,
        borderRadius: 2,
        flexShrink: 0,
        border: "1px dashed " + (state === "pulsing" ? "var(--cobalt)" : "var(--line)"),
        background: state === "pulsing" ? "var(--accent-soft)" : "var(--bg)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transition: "all 0.3s var(--ease)",
        color: state === "pulsing" ? "var(--cobalt)" : "var(--ink-3)",
        fontFamily: "var(--font-mono)",
        fontSize: 11,
        letterSpacing: "0.12em",
        animation: state === "pulsing" ? "slotPulse 1.4s ease-in-out infinite" : "none",
      }}
    >
      {state === "pulsing" ? "..." : "—"}
    </div>
  );
}

function FeaturedRow({
  books,
  filledCount,
  activeIdx,
  locale = "ja",
}: {
  books: BookData[];
  filledCount: number;
  activeIdx: number;
  locale?: Locale;
}) {
  const en = locale === "en";
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, color: "var(--ink)", fontSize: 22, fontFamily: "var(--font-display)", fontWeight: 700 }}>
          {en ? "Everyone's Books" : "みんなの絵本"}
        </h3>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--cobalt)", letterSpacing: "0.1em", fontWeight: 600 }}>
          {en ? `Class of '98 Reunion · ${filledCount}/${books.length} books` : `1998年 3年同期会 · ${filledCount}/${books.length}冊`}
        </span>
        <div style={{ flex: 1 }} />
        <span style={{ display: "flex", gap: 5 }}>
          {books.map((_, i) => (
            <span
              key={i}
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: i < filledCount ? "var(--cobalt)" : "var(--line)",
                transition: "background-color 0.3s var(--ease)",
              }}
            />
          ))}
        </span>
      </div>
      {/* Scrolls sideways: focusable and named so keyboards can reach it (UX-08). */}
      <div
        data-scroll-shelf
        role="region"
        tabIndex={0}
        aria-label={locale === "en" ? "Shared bookshelf" : "みんなの本棚"}
        style={{ display: "flex", gap: 16, overflowX: "auto", paddingBottom: 6 }}
      >
        {books.map((b, i) => {
          const placed = i < filledCount;
          const isNewest = i === filledCount - 1;
          if (!placed) {
            return <EmptySlot key={i} size="md" state={i === filledCount ? "pulsing" : "empty"} />;
          }
          return (
            <div key={i} style={{ animation: isNewest ? "bookLand 0.65s cubic-bezier(.2,.8,.2,1)" : "none" }}>
              <BookCover
                title={b.title}
                subtitle={b.subtitle}
                paletteIdx={b.paletteIdx}
                size="md"
                pages={b.pages}
                glow={i === activeIdx}
                cover={b.cover}
                volume={String(i + 1).padStart(2, "0")}
                locale={locale}
              />
              <AuthorChip name={b.author} color={b.authorColor} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// クラスごとの本棚。実際の本棚（/shelf/[shareUuid]）と同じ曲面の本棚を
// タブで切り替えて見せられる。
// 工房（950ms ごとに進む）が親を再描画しても、本棚の舞台まで巻き込まないよう memo する。
const ClassShelves = memo(function ClassShelves({ rows, locale }: { rows: ClassRowData[]; locale: Locale }) {
  const en = locale === "en";
  const [selected, setSelected] = useState(0);
  const row = rows[Math.min(selected, rows.length - 1)];

  return (
    <div>
      <div
        role="group"
        aria-label={en ? "Choose a class" : "クラスを選ぶ"}
        style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}
      >
        {rows.map((r, i) => {
          const active = i === selected;
          return (
            <button
              key={r.title}
              type="button"
              aria-pressed={active}
              onClick={() => setSelected(i)}
              className="pill"
              style={{
                cursor: "pointer",
                minHeight: 36,
                padding: "7px 14px",
                fontSize: 12.5,
                fontWeight: 600,
                background: active ? "var(--cobalt)" : "var(--bg)",
                color: active ? "var(--paper)" : "var(--ink-2)",
                borderColor: active ? "var(--cobalt)" : "var(--line)",
                transition: "background-color 0.25s var(--ease), color 0.25s var(--ease), border-color 0.25s var(--ease)",
              }}
            >
              {r.title}
              <span
                style={{
                  marginLeft: 6,
                  fontFamily: "var(--font-mono)",
                  fontSize: 10,
                  color: active ? "rgba(243,240,234,.88)" : "var(--ink-3)",
                }}
              >
                {r.count}
                {en ? " books" : "冊"}
              </span>
            </button>
          );
        })}
      </div>
      <LandingShelfArchive
        books={row.books}
        locale={locale}
        shelfName={row.title}
        className="omoide-class-archive"
      />
    </div>
  );
});

function Workshop({
  title,
  stage,
  stages,
  paletteIdx,
  progress,
  cover,
  locale = "ja",
}: {
  title: string;
  stage: number;
  stages: string[];
  paletteIdx: number;
  progress: number;
  cover: string;
  locale?: Locale;
}) {
  const en = locale === "en";
  const p = COVER_PALETTES[paletteIdx % COVER_PALETTES.length];
  const shown = stage >= 1;
  const finished = stage >= 5;
  return (
    <div
      style={{
        width: "100%",
        padding: "24px 22px",
        background: "var(--bg)",
        borderRadius: 4,
        border: "1px solid var(--line)",
        display: "flex",
        flexDirection: "column",
        gap: 18,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: "var(--cobalt)",
            animation: "float-y 1.2s ease-in-out infinite",
            flexShrink: 0,
          }}
        />
        <h3 style={{ margin: 0, color: "var(--ink)", fontSize: 15, fontFamily: "var(--font-display)", fontWeight: 700 }}>
          {en ? "Being made right now" : "いま、生まれている絵本"}
        </h3>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: 272,
          position: "relative",
          background: "var(--paper)",
          borderRadius: 2,
          border: "1px solid var(--line)",
        }}
      >
        <div
          style={{
            width: 156,
            height: 218,
            position: "relative",
            zIndex: 2,
            transform: shown ? "scale(1) translateY(0)" : "scale(0.86) translateY(14px)",
            opacity: shown ? 1 : 0,
            transition: "all 0.6s var(--ease)",
          }}
        >
          {!finished && (
            <div
              className="shimmer"
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 2,
                border: "1px solid var(--line)",
                background: `linear-gradient(155deg, ${p[0]}, ${p[1]})`,
                boxShadow: "0 18px 34px -20px rgba(20, 16, 10, 0.45)",
              }}
            />
          )}
          {finished && (
            <div style={{ animation: "bookPop 0.5s cubic-bezier(.2,.8,.2,1)" }}>
              <BookCover
                title={title}
                subtitle={en ? "In progress" : "制作中"}
                paletteIdx={paletteIdx}
                pages={null}
                size="md"
                cover={cover}
                locale={locale}
                style={{ width: 156, height: 218 }}
              />
            </div>
          )}
          {!finished && (
            <>
              <div
                style={{
                  position: "absolute",
                  left: 14,
                  right: 14,
                  top: 14,
                  height: 82,
                  borderRadius: 2,
                  background: p[2],
                  opacity: stage >= 2 ? 0.85 : 0,
                  transition: "opacity 0.5s",
                  backgroundImage: `repeating-linear-gradient(${(paletteIdx * 23) % 180}deg, rgba(0,0,0,.12) 0 1px, transparent 1px ${5 + (paletteIdx % 4)}px)`,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: 14,
                  right: 14,
                  top: 112,
                  height: 9,
                  background: p[4],
                  opacity: stage >= 3 ? 0.85 : 0,
                  borderRadius: 1,
                  transition: "opacity 0.5s",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: 14,
                  top: 130,
                  width: "60%",
                  height: 7,
                  background: p[4],
                  opacity: stage >= 3 ? 0.6 : 0,
                  borderRadius: 1,
                  transition: "opacity 0.5s 0.1s",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: 14,
                  bottom: 14,
                  width: 34,
                  height: 14,
                  borderRadius: 1,
                  background: "var(--cobalt)",
                  opacity: stage >= 4 ? 0.9 : 0,
                  transition: "opacity 0.5s",
                }}
              />
            </>
          )}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        {stages.map((s, i) => {
          const done = i < stage;
          const cur = i === stage;
          return (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 12.5,
                color: done ? "var(--ink-3)" : cur ? "var(--ink)" : "var(--ink-3)",
                fontWeight: cur ? 600 : 400,
              }}
            >
              <span
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 2,
                  background: done ? "var(--cobalt)" : cur ? "var(--paper)" : "transparent",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 10,
                  flexShrink: 0,
                  border: cur
                    ? "1px solid var(--cobalt)"
                    : done
                      ? "1px solid var(--cobalt)"
                      : "1px solid var(--line)",
                }}
              >
                {done ? (
                  "✓"
                ) : cur ? (
                  <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--cobalt)" }} />
                ) : (
                  ""
                )}
              </span>
              <span style={{ flex: 1 }}>{s}</span>
              {cur && (
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--cobalt)", letterSpacing: "0.1em" }}>
                  ...
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontFamily: "var(--font-mono)",
            fontSize: 10.5,
            color: "var(--cobalt)",
            letterSpacing: "0.12em",
            fontWeight: 600,
          }}
        >
          <span>{en ? "PROGRESS" : "進行"}</span>
          <span>{Math.round(progress * 100)}%</span>
        </div>
        <div style={{ height: 2, background: "var(--line)", overflow: "hidden" }}>
          <div
            style={{
              width: `${progress * 100}%`,
              height: "100%",
              background: "var(--cobalt)",
              transition: "width 0.5s linear",
            }}
          />
        </div>
      </div>
    </div>
  );
}

const STAGES_JA = ["シナリオ要約", "下絵スケッチ", "本文の生成", "配色と装丁", "印刷データ", "完成・配本"];
const STAGES_EN = ["Summarizing your story", "Sketching illustrations", "Writing the text", "Layout & design", "Print-ready files", "Done"];

export function ShelfScene({ embedded = false, locale = "ja" }: { embedded?: boolean; locale?: Locale }) {
  const en = locale === "en";
  const stages = en ? STAGES_EN : STAGES_JA;
  const featuredBooks = selectFeaturedBooks(locale);
  const classRows = selectClassRows(locale);
  const [filled, setFilled] = useState(0);
  const [stage, setStage] = useState(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      setFilled(featuredBooks.length);
      setStage(stages.length);
      return;
    }
    const stageMs = 950;
    const id = setInterval(() => {
      setStage((prev) => {
        if (prev >= stages.length) {
          setFilled((f) => (f >= featuredBooks.length ? 1 : f + 1));
          return 0;
        }
        return prev + 1;
      });
    }, stageMs);
    return () => clearInterval(id);
  }, [stages.length, featuredBooks.length, reducedMotion]);

  const progress = Math.min(1, stage / stages.length);
  const currentBook = featuredBooks[filled % featuredBooks.length];

  return (
    <div
      className="omoide"
      style={{
        width: "100%",
        minHeight: "100%",
        background: "var(--paper)",
        padding: embedded ? "0" : "40px 48px 60px",
        color: "var(--ink)",
        fontFamily: "var(--font-body)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        className="omoide-grid-shelf"
        style={{
          display: "grid",
          gridTemplateColumns: "330px minmax(0, 1fr)",
          gap: 32,
          position: "relative",
          zIndex: 2,
        }}
      >
        <Workshop
          title={currentBook.title}
          stage={stage}
          stages={stages}
          paletteIdx={currentBook.paletteIdx}
          progress={progress}
          cover={currentBook.cover}
          locale={locale}
        />

        <div style={{ display: "flex", flexDirection: "column", gap: 32, minWidth: 0 }}>
          <FeaturedRow books={featuredBooks} filledCount={filled} activeIdx={-1} locale={locale} />
          <ClassShelves rows={classRows} locale={locale} />
        </div>
      </div>
    </div>
  );
}

export function ShelfSection({ copy }: { copy: Copy }) {
  const ja = copy.locale === "ja";
  return (
    <section
      id="shelf"
      className="omoide-pad"
      style={{
        padding: "88px 56px",
        background: "var(--paper)",
        borderBottom: "1px solid var(--line)",
        position: "relative",
        overflow: "clip",
      }}
    >
      <div style={{ maxWidth: 1280, margin: "0 auto" }}>
        <ArchiveReveal>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              marginBottom: 36,
              gap: 28,
              flexWrap: "wrap",
            }}
          >
            <div>
              <ArchiveEyebrow index="03" label={ja ? "共有本棚" : "Shared shelf"} />
              <h2 style={{ fontSize: 40, margin: "0 0 12px", maxWidth: 720, lineHeight: 1.2, textWrap: "balance" }}>
                {ja ? "皆の人生が1冊ずつ、本棚に並んでいく。" : "One by one, the books fill the shelf."}
              </h2>
              <p style={{ fontSize: 15, color: "var(--ink-2)", margin: 0, maxWidth: 540, lineHeight: 1.75 }}>
                {ja
                  ? "工房で生まれた絵本は「みんなの絵本」に。みんなが書いた1冊は、誰かの本棚にも届く。"
                  : 'Each book leaves the workshop and lands on "Everyone\'s Books." One book reaches many shelves.'}
              </p>
            </div>
            <div className="lp-box">
              {ja ? "1998年 3年同期会 · 65冊" : "Class of '98 Reunion · 65 books"}
            </div>
          </div>
        </ArchiveReveal>
        <div
          className="omoide-shelf-card"
          style={{
            borderRadius: 4,
            background: "var(--paper)",
            border: "1px solid var(--line)",
            padding: "32px 32px 36px",
          }}
        >
          <ShelfScene embedded={true} locale={copy.locale} />
        </div>
      </div>
    </section>
  );
}
