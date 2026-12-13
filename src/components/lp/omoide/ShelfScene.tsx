"use client";

// Shared bookshelf scene aligned to ShelfArchive: archival bookbinding workshop
// on the left, CoverFace-style miniature books landing in "Everyone's Books",
// and live curved ShelfArchive with class tabs below.

import { type CSSProperties, memo, useEffect, useState } from "react";
import type { Copy, Locale } from "./copy";
import { ShelfBookCover } from "@/components/shelfArchive/ShelfBookCover";
import { volumeNumber } from "@/components/shelfArchive/types";
import { clothPaletteFor } from "@/lib/shelf3d/palette";
import { LandingShelfArchive } from "./LandingShelfArchive";
import { useReducedMotion } from "./useReducedMotion";
import { ArchiveEyebrow, ArchiveReveal } from "./ArchiveMotion";
import {
  classRows as selectClassRows,
  featuredBooks as selectFeaturedBooks,
  sampleBookId,
  type BookData,
  type ClassRowData,
} from "./sampleShelf";

export const COVER_META_INK = "rgba(31,27,22,.7)";

function SampleCover({ book, index, locale }: { book: BookData; index: number; locale: Locale }) {
  const { cloth } = clothPaletteFor(sampleBookId(book));
  return (
    <div className="sample-binding" style={{ "--cloth": cloth } as CSSProperties}>
      <ShelfBookCover
        title={book.title}
        author={book.author}
        cover={book.cover}
        volume={volumeNumber(index)}
        brand={locale === "en" ? "Omoidana" : "おもいだな"}
      />
    </div>
  );
}

function FeaturedRow({
  books,
  filledCount,
  locale = "ja",
}: {
  books: BookData[];
  filledCount: number;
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
        className="featured-volumes"
      >
        {books.map((book, i) => i < filledCount ? (
          <figure key={book.cover} className="featured-volume">
            <SampleCover book={book} index={i} locale={locale} />
            <figcaption style={{ color: COVER_META_INK }}>
              <span>{book.subtitle}</span>
              {book.pages != null && <span>{book.pages}p</span>}
            </figcaption>
          </figure>
        ) : (
          <div key={book.cover} aria-hidden="true" className="featured-slot" data-next={i === filledCount}>
            <span>No.{volumeNumber(i)}</span>
          </div>
        ))}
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
  book,
  index,
  stage,
  stages,
  progress,
  locale,
}: {
  book: BookData;
  index: number;
  stage: number;
  stages: string[];
  progress: number;
  locale: Locale;
}) {
  const en = locale === "en";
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

      <div className="workshop-desk" data-stage={stage}>
        <SampleCover key={book.cover} book={book} index={index} locale={locale} />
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

const STAGES_JA = ["シナリオ要約", "下絵スケッチ", "本文の生成", "配色と装丁", "ページの確認", "本棚で共有"];
const STAGES_EN = ["Summarizing your story", "Sketching illustrations", "Writing the text", "Layout & design", "Checking pages", "Sharing on the shelf"];

export function ShelfScene({ embedded = false, locale = "ja", paused = false }: { embedded?: boolean; locale?: Locale; paused?: boolean }) {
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
    if (paused) return;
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
  }, [stages.length, featuredBooks.length, reducedMotion, paused]);

  const progress = Math.min(1, stage / stages.length);
  const currentIndex = filled % featuredBooks.length;

  return (
    <div
      className={embedded ? "shelf-workshop" : "omoide shelf-workshop"}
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
          book={featuredBooks[currentIndex]}
          index={currentIndex}
          stage={stage}
          stages={stages}
          progress={progress}
          locale={locale}
        />

        <div style={{ display: "flex", flexDirection: "column", gap: 32, minWidth: 0 }}>
          <FeaturedRow books={featuredBooks} filledCount={filled} locale={locale} />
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
