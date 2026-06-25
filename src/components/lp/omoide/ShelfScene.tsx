"use client";

// Shared bookshelf scene: an animated "workshop" that generates a book through
// staged steps, then completed books land on the shared shelf. Ported from the
// handoff (components/shelf-scene.jsx). Keyframes (bookLand/bookPop/sparkle/
// slotPulse) live in omoide.css.

import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { Copy, Locale } from "./copy";
import { COVER_PALETTES } from "./CoverScene";

interface BookData {
  title: string;
  subtitle?: string;
  paletteIdx: number;
  pages: number | null;
  author: string;
  authorColor: string;
  cover: string;
}

type Size = "sm" | "md" | "lg";

function BookCover({
  title,
  subtitle,
  paletteIdx = 0,
  pages,
  size = "md",
  glow = false,
  cover,
  style = {},
}: {
  title: string;
  subtitle?: string;
  paletteIdx?: number;
  pages?: number | null;
  size?: Size;
  glow?: boolean;
  cover: string;
  style?: CSSProperties;
}) {
  const p = COVER_PALETTES[paletteIdx % COVER_PALETTES.length];
  const dims = {
    sm: { w: 110, h: 152, titleFs: 13, subFs: 9, pad: 9, frame: 5, spine: 5 },
    md: { w: 180, h: 252, titleFs: 17, subFs: 10, pad: 14, frame: 7, spine: 7 },
    lg: { w: 240, h: 320, titleFs: 22, subFs: 12, pad: 18, frame: 9, spine: 9 },
  }[size];
  const titleColor = p[1];

  return (
    <div
      style={{
        width: dims.w,
        height: dims.h,
        borderRadius: 4,
        overflow: "hidden",
        position: "relative",
        flexShrink: 0,
        background: `linear-gradient(155deg, ${p[0]}, ${p[1]})`,
        boxShadow: glow
          ? `0 0 0 2px ${p[3]}, 0 0 28px -4px ${p[3]}, 0 14px 32px -14px rgba(31,27,22,.32)`
          : "0 10px 22px -10px rgba(31,27,22,.32), 0 2px 6px rgba(31,27,22,.10)",
        transition: "transform .25s, box-shadow .25s",
        cursor: "pointer",
        ...style,
      }}
    >
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: dims.spine, background: "linear-gradient(90deg, rgba(0,0,0,.35), rgba(0,0,0,0))", pointerEvents: "none" }} />
      <div
        style={{
          position: "absolute",
          left: dims.frame + dims.spine * 0.4,
          right: dims.frame,
          top: dims.frame,
          bottom: dims.frame,
          background: p[2],
          borderRadius: 2,
          boxShadow: "inset 0 0 0 1px rgba(31,27,22,.12), 0 1px 0 rgba(0,0,0,.1)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ padding: `${dims.pad * 0.6}px ${dims.pad * 0.7}px ${dims.pad * 0.4}px`, textAlign: "center" }}>
          <div style={{ fontFamily: "var(--font-display)", fontSize: dims.titleFs, lineHeight: 1.15, color: titleColor, fontWeight: 700, letterSpacing: "0.02em", textWrap: "balance" }}>{title}</div>
        </div>
        <div style={{ flex: 1, margin: `0 ${dims.pad * 0.6}px`, position: "relative", minHeight: 0, borderRadius: 4, overflow: "hidden" }}>
          <img src={cover} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        </div>
        <div
          style={{
            padding: `${dims.pad * 0.35}px ${dims.pad * 0.7}px ${dims.pad * 0.55}px`,
            borderTop: "1px dashed rgba(31,27,22,.15)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            minHeight: dims.subFs + 14,
          }}
        >
          {subtitle ? <span style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: dims.subFs, color: "rgba(31,27,22,.55)" }}>{subtitle}</span> : <span />}
          {pages != null && <span style={{ fontFamily: "var(--font-mono)", fontSize: dims.subFs - 1, color: "rgba(31,27,22,.55)", letterSpacing: ".05em" }}>{pages}p</span>}
        </div>
      </div>
      <div style={{ position: "absolute", left: dims.spine, right: 0, bottom: 0, height: 3, pointerEvents: "none", background: `repeating-linear-gradient(90deg, ${p[2]} 0 2px, rgba(31,27,22,.08) 2px 3px)` }} />
    </div>
  );
}

function AuthorChip({ name, color = "#D97757", dark = false }: { name: string; color?: string; dark?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}>
      <div style={{ width: 18, height: 18, borderRadius: "50%", background: color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-display)", fontSize: 10, flexShrink: 0 }}>{name[0]}</div>
      <div style={{ fontSize: 12, color: dark ? "rgba(255,255,255,.78)" : "var(--ink-2)", fontWeight: 500 }}>{name}</div>
    </div>
  );
}

function EmptySlot({ size = "md", state = "empty" }: { size?: Size; state?: "empty" | "pulsing" }) {
  const dims = { sm: { w: 110, h: 152 }, md: { w: 180, h: 252 }, lg: { w: 240, h: 320 } }[size];
  return (
    <div
      style={{
        width: dims.w,
        height: dims.h,
        borderRadius: 12,
        flexShrink: 0,
        border: "1.5px dashed var(--line)",
        background: state === "pulsing" ? "var(--accent-soft)" : "transparent",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transition: "all .3s",
        color: "var(--ink-3)",
        fontFamily: "var(--font-mono)",
        fontSize: 11,
        animation: state === "pulsing" ? "slotPulse 1.4s ease-in-out infinite" : "none",
      }}
    >
      {state === "pulsing" ? "..." : "─"}
    </div>
  );
}

function FeaturedRow({ books, filledCount, activeIdx, locale = "ja" }: { books: BookData[]; filledCount: number; activeIdx: number; locale?: Locale }) {
  const en = locale === "en";
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, color: "var(--ink)", fontSize: 24, fontFamily: "var(--font-display)", fontWeight: 700 }}>{en ? "Everyone's Books" : "みんなの絵本"}</h3>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--ink-3)", letterSpacing: ".1em" }}>
          {en ? `Class of '98 Reunion · ${filledCount}/${books.length} books` : `1998年 3年同期会 · ${filledCount}/${books.length}冊`}
        </span>
        <div style={{ flex: 1 }} />
        <span style={{ display: "flex", gap: 4 }}>
          {books.map((_, i) => (
            <span key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: i < filledCount ? "var(--accent)" : "var(--line)", transition: "background .3s" }} />
          ))}
        </span>
      </div>
      <div style={{ display: "flex", gap: 18, overflowX: "auto", paddingBottom: 4 }}>
        {books.map((b, i) => {
          const placed = i < filledCount;
          const isNewest = i === filledCount - 1;
          if (!placed) {
            return <EmptySlot key={i} size="md" state={i === filledCount ? "pulsing" : "empty"} />;
          }
          return (
            <div key={i} style={{ animation: isNewest ? "bookLand .7s cubic-bezier(.2,1.4,.5,1)" : "none" }}>
              <BookCover title={b.title} subtitle={b.subtitle} paletteIdx={b.paletteIdx} size="md" pages={b.pages} glow={i === activeIdx} cover={b.cover} />
              <AuthorChip name={b.author} color={b.authorColor} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ClassRow({ title, count, books, locale = "ja" }: { title: string; count: number; books: BookData[]; locale?: Locale }) {
  const en = locale === "en";
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 12 }}>
        <h4 style={{ margin: 0, color: "var(--ink)", fontSize: 16, fontFamily: "var(--font-display)", fontWeight: 600 }}>{title}</h4>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--ink-3)", letterSpacing: ".08em" }}>{count}{en ? " books" : "冊"}</span>
      </div>
      <div style={{ display: "flex", gap: 12, overflowX: "auto", paddingBottom: 4 }}>
        {books.map((b, i) => (
          <div key={i}>
            <BookCover title={b.title} subtitle={b.subtitle} paletteIdx={b.paletteIdx} size="sm" pages={b.pages} cover={b.cover} />
            <AuthorChip name={b.author} color={b.authorColor} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Workshop({ title, stage, stages, paletteIdx, progress, cover, locale = "ja" }: { title: string; stage: number; stages: string[]; paletteIdx: number; progress: number; cover: string; locale?: Locale }) {
  const en = locale === "en";
  const p = COVER_PALETTES[paletteIdx % COVER_PALETTES.length];
  const shown = stage >= 1;
  const finished = stage >= 5;
  return (
    <div style={{ width: "100%", padding: "28px 24px", background: "var(--paper)", borderRadius: 18, border: "1px solid var(--line-2)", boxShadow: "var(--shadow-2)", display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--accent)", boxShadow: "0 0 8px var(--accent)", animation: "float-y 1.2s ease-in-out infinite", alignSelf: "center" }} />
        <h3 style={{ margin: 0, color: "var(--ink)", fontSize: 16, fontFamily: "var(--font-display)" }}>{en ? "Being made right now" : "いま、生まれている絵本"}</h3>
      </div>

      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: 280, position: "relative", background: "var(--bg)", borderRadius: 12, border: "1px solid var(--line-2)" }}>
        <div style={{ position: "absolute", width: 220, height: 220, borderRadius: "50%", background: `radial-gradient(circle, ${p[3]}22 0%, transparent 65%)`, filter: "blur(8px)", opacity: shown ? 1 : 0, transition: "opacity .6s" }} />

        <div style={{ width: 160, height: 224, position: "relative", zIndex: 2, transform: shown ? "scale(1) translateY(0)" : "scale(0.6) translateY(20px)", opacity: shown ? 1 : 0, transition: "all .6s cubic-bezier(.2,.7,.3,1)" }}>
          {!finished && (
            <div className="shimmer" style={{ position: "absolute", inset: 0, borderRadius: 10, background: `linear-gradient(155deg, ${p[0]}, ${p[1]})`, boxShadow: "0 14px 32px -14px rgba(0,0,0,.5)" }} />
          )}
          {finished && (
            <div style={{ animation: "bookPop .5s cubic-bezier(.2,1.4,.5,1)" }}>
              <BookCover title={title} subtitle={en ? "In progress" : "制作中"} paletteIdx={paletteIdx} pages={null} size="md" cover={cover} style={{ width: 160, height: 224 }} />
            </div>
          )}
          {!finished && (
            <>
              <div style={{ position: "absolute", left: 14, right: 14, top: 14, height: 80, borderRadius: 4, background: p[2], opacity: stage >= 2 ? 0.85 : 0, transition: "opacity .5s", backgroundImage: `repeating-linear-gradient(${(paletteIdx * 23) % 180}deg, rgba(0,0,0,.12) 0 1px, transparent 1px ${5 + (paletteIdx % 4)}px)` }} />
              <div style={{ position: "absolute", left: 14, right: 14, top: 110, height: 10, background: p[4], opacity: stage >= 3 ? 0.9 : 0, borderRadius: 2, transition: "opacity .5s" }} />
              <div style={{ position: "absolute", left: 14, top: 130, width: "60%", height: 7, background: p[4], opacity: stage >= 3 ? 0.6 : 0, borderRadius: 2, transition: "opacity .5s .1s" }} />
              <div style={{ position: "absolute", left: 14, bottom: 14, width: 30, height: 14, borderRadius: 3, background: "rgba(0,0,0,.55)", opacity: stage >= 4 ? 1 : 0, transition: "opacity .5s" }} />
            </>
          )}
        </div>

        {finished && (
          <>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                style={{
                  position: "absolute",
                  left: `${50 + Math.cos((i / 6) * Math.PI * 2) * 28}%`,
                  top: `${50 + Math.sin((i / 6) * Math.PI * 2) * 28}%`,
                  width: 4,
                  height: 4,
                  borderRadius: "50%",
                  background: p[3],
                  animation: `sparkle 1s ease-out ${i * 0.05}s forwards`,
                  pointerEvents: "none",
                }}
              />
            ))}
          </>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {stages.map((s, i) => {
          const done = i < stage;
          const cur = i === stage;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: done ? "var(--ink-3)" : cur ? "var(--ink)" : "var(--ink-3)" }}>
              <span style={{ width: 16, height: 16, borderRadius: "50%", background: done ? "var(--accent)" : cur ? "var(--paper)" : "var(--paper-2)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, flexShrink: 0, border: cur ? "1.5px solid var(--accent)" : "none" }}>
                {done ? "✓" : cur ? <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--accent)", animation: "float-y .8s ease-in-out infinite" }} /> : ""}
              </span>
              <span style={{ flex: 1 }}>{s}</span>
              {cur && <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--accent)", letterSpacing: ".1em" }}>...</span>}
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--ink-3)", letterSpacing: ".1em" }}>
          <span>{en ? "Progress" : "進行"}</span>
          <span>{Math.round(progress * 100)}%</span>
        </div>
        <div style={{ height: 3, background: "var(--paper-2)", borderRadius: 2, overflow: "hidden" }}>
          <div style={{ width: `${progress * 100}%`, height: "100%", background: "var(--accent)", transition: "width .5s linear" }} />
        </div>
      </div>
    </div>
  );
}

const COVERS_DIR = "/lp/covers/life";

const FEATURED_BOOKS_JA: BookData[] = [
  { title: "看護師になった私", subtitle: "夜勤明けの空", paletteIdx: 0, pages: 6, author: "ユキ", authorColor: "#D97757", cover: `${COVERS_DIR}/featured-nurse-dawn.webp` },
  { title: "三代目のラーメン屋", subtitle: "父の味を継いで", paletteIdx: 1, pages: 8, author: "ナオ", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/featured-ramen-shop.webp` },
  { title: "保育士の毎日", subtitle: "園庭でのひととき", paletteIdx: 2, pages: 5, author: "ミカ", authorColor: "#A9774D", cover: `${COVERS_DIR}/featured-nursery-teacher.webp` },
  { title: "プログラマーの夜", subtitle: "画面の向こうの世界", paletteIdx: 3, pages: 10, author: "ケン", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/featured-programmer-night.webp` },
  { title: "花屋を始めた朝", subtitle: "小さな店からのスタート", paletteIdx: 4, pages: 6, author: "サキ", authorColor: "#C7565E", cover: `${COVERS_DIR}/featured-flower-shop.webp` },
];

const CLASS_ROWS_JA: { title: string; count: number; books: BookData[] }[] = [
  {
    title: "3年A組",
    count: 24,
    books: [
      { title: "農家を継いで", subtitle: "実家の畑に立つ", paletteIdx: 5, pages: 4, author: "ハル", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classA-farmer-field.webp` },
      { title: "旅行会社で働く", subtitle: "空港のロビーにて", paletteIdx: 6, pages: 6, author: "リョウ", authorColor: "#C99C42", cover: `${COVERS_DIR}/classA-travel-agent.webp` },
      { title: "獣医になった", subtitle: "動物病院の朝", paletteIdx: 7, pages: 5, author: "アヤ", authorColor: "#4D7BB6", cover: `${COVERS_DIR}/classA-veterinarian.webp` },
      { title: "消防士の出動", subtitle: "夜のサイレン", paletteIdx: 8, pages: 5, author: "ジン", authorColor: "#B85478", cover: `${COVERS_DIR}/classA-firefighter.webp` },
      { title: "パン屋の朝", subtitle: "焼きたての香り", paletteIdx: 9, pages: 4, author: "ノブ", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classA-bakery-morning.webp` },
      { title: "美容師になって", subtitle: "鏡の前のお客様", paletteIdx: 0, pages: 6, author: "ミナ", authorColor: "#D97757", cover: `${COVERS_DIR}/classA-hairdresser.webp` },
      { title: "工務店の二代目", subtitle: "現場での一日", paletteIdx: 2, pages: 5, author: "タツ", authorColor: "#A9774D", cover: `${COVERS_DIR}/classA-construction.webp` },
    ],
  },
  {
    title: "3年B組",
    count: 22,
    books: [
      { title: "タクシー運転手の夜", subtitle: "街の灯りを乗せて", paletteIdx: 3, pages: 6, author: "コウ", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classB-taxi-driver.webp` },
      { title: "中学校の音楽教師", subtitle: "放課後の音楽室", paletteIdx: 6, pages: 4, author: "ハナ", authorColor: "#C99C42", cover: `${COVERS_DIR}/classB-music-teacher.webp` },
      { title: "図書館司書になって", subtitle: "静かな書架のあいだ", paletteIdx: 1, pages: 5, author: "ユイ", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classB-librarian.webp` },
      { title: "自動車整備士", subtitle: "工場でのひととき", paletteIdx: 5, pages: 8, author: "シン", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classB-mechanic.webp` },
      { title: "漁師になった", subtitle: "夜明けの港", paletteIdx: 7, pages: 4, author: "ナル", authorColor: "#4D7BB6", cover: `${COVERS_DIR}/classB-fisherman.webp` },
      { title: "介護の仕事", subtitle: "朝の見守り", paletteIdx: 9, pages: 5, author: "テル", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classB-caregiver.webp` },
      { title: "パティシエの朝", subtitle: "ケーキの仕上げ", paletteIdx: 4, pages: 6, author: "アキ", authorColor: "#C7565E", cover: `${COVERS_DIR}/classB-patissier.webp` },
    ],
  },
  {
    title: "3年C組",
    count: 19,
    books: [
      { title: "イラストレーターの仕事部屋", subtitle: "締め切り前の一枚", paletteIdx: 4, pages: 5, author: "リン", authorColor: "#C7565E", cover: `${COVERS_DIR}/classC-illustrator.webp` },
      { title: "地元に戻って農業", subtitle: "田んぼに立つ朝", paletteIdx: 2, pages: 4, author: "サト", authorColor: "#A9774D", cover: `${COVERS_DIR}/classC-rice-farmer.webp` },
      { title: "助産師になった", subtitle: "産院の夜勤", paletteIdx: 8, pages: 6, author: "マイ", authorColor: "#B85478", cover: `${COVERS_DIR}/classC-midwife.webp` },
      { title: "ITエンジニアの日々", subtitle: "在宅勤務の窓辺", paletteIdx: 1, pages: 4, author: "ヨウ", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classC-it-engineer.webp` },
      { title: "雑貨店をひらく", subtitle: "開店準備の朝", paletteIdx: 0, pages: 8, author: "エミ", authorColor: "#D97757", cover: `${COVERS_DIR}/classC-zakka-shop.webp` },
      { title: "高校の体育教師", subtitle: "グラウンドの朝礼", paletteIdx: 6, pages: 5, author: "リカ", authorColor: "#C99C42", cover: `${COVERS_DIR}/classC-pe-teacher.webp` },
      { title: "市役所で働く", subtitle: "窓口のある一日", paletteIdx: 3, pages: 6, author: "イチ", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classC-city-hall.webp` },
    ],
  },
];

const STAGES_JA = ["シナリオ要約", "下絵スケッチ", "本文の生成", "配色と装丁", "印刷データ", "完成・配本"];
const STAGES_EN = ["Summarizing your story", "Sketching illustrations", "Writing the text", "Layout & design", "Print-ready files", "Done"];

const COVERS_DIR_EN = COVERS_DIR;

const FEATURED_BOOKS_EN: BookData[] = [
  { title: "Becoming a Nurse", subtitle: "Dawn after the night shift", paletteIdx: 0, pages: 6, author: "Yuki", authorColor: "#D97757", cover: `${COVERS_DIR_EN}/featured-nurse-dawn.webp` },
  { title: "Third-Generation Ramen", subtitle: "Carrying on my father's recipe", paletteIdx: 1, pages: 8, author: "Nao", authorColor: "#3F6F4F", cover: `${COVERS_DIR_EN}/featured-ramen-shop.webp` },
  { title: "Life as a Nursery Teacher", subtitle: "Afternoons in the schoolyard", paletteIdx: 2, pages: 5, author: "Mika", authorColor: "#A9774D", cover: `${COVERS_DIR_EN}/featured-nursery-teacher.webp` },
  { title: "A Programmer's Night", subtitle: "World behind the screen", paletteIdx: 3, pages: 10, author: "Ken", authorColor: "#7A5AE0", cover: `${COVERS_DIR_EN}/featured-programmer-night.webp` },
  { title: "Opening a Flower Shop", subtitle: "The morning it all began", paletteIdx: 4, pages: 6, author: "Saki", authorColor: "#C7565E", cover: `${COVERS_DIR_EN}/featured-flower-shop.webp` },
];

const CLASS_ROWS_EN: { title: string; count: number; books: BookData[] }[] = [
  {
    title: "Class 3-A",
    count: 24,
    books: [
      { title: "Taking Over the Farm", subtitle: "Back on my family's land", paletteIdx: 5, pages: 4, author: "Hal", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classA-farmer-field.webp` },
      { title: "Life at a Travel Agency", subtitle: "Airport lobby, every day", paletteIdx: 6, pages: 6, author: "Leo", authorColor: "#C99C42", cover: `${COVERS_DIR}/classA-travel-agent.webp` },
      { title: "Becoming a Vet", subtitle: "Mornings at the animal clinic", paletteIdx: 7, pages: 5, author: "Ava", authorColor: "#4D7BB6", cover: `${COVERS_DIR}/classA-veterinarian.webp` },
      { title: "On Call as a Firefighter", subtitle: "Sirens in the night", paletteIdx: 8, pages: 5, author: "Jin", authorColor: "#B85478", cover: `${COVERS_DIR}/classA-firefighter.webp` },
      { title: "The Bakery at Dawn", subtitle: "Smell of fresh bread", paletteIdx: 9, pages: 4, author: "Nobu", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classA-bakery-morning.webp` },
      { title: "Becoming a Hairstylist", subtitle: "In front of the mirror", paletteIdx: 0, pages: 6, author: "Mina", authorColor: "#D97757", cover: `${COVERS_DIR}/classA-hairdresser.webp` },
      { title: "Running the Family Business", subtitle: "A day on the job site", paletteIdx: 2, pages: 5, author: "Tats", authorColor: "#A9774D", cover: `${COVERS_DIR}/classA-construction.webp` },
    ],
  },
  {
    title: "Class 3-B",
    count: 22,
    books: [
      { title: "Night Shifts as a Taxi Driver", subtitle: "City lights in the mirror", paletteIdx: 3, pages: 6, author: "Ko", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classB-taxi-driver.webp` },
      { title: "Teaching Music at Middle School", subtitle: "After school in the music room", paletteIdx: 6, pages: 4, author: "Hana", authorColor: "#C99C42", cover: `${COVERS_DIR}/classB-music-teacher.webp` },
      { title: "A Life in the Library", subtitle: "Between the quiet stacks", paletteIdx: 1, pages: 5, author: "Yui", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classB-librarian.webp` },
      { title: "Car Mechanic", subtitle: "A moment at the garage", paletteIdx: 5, pages: 8, author: "Shin", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classB-mechanic.webp` },
      { title: "Becoming a Fisherman", subtitle: "The harbor at dawn", paletteIdx: 7, pages: 4, author: "Naru", authorColor: "#4D7BB6", cover: `${COVERS_DIR}/classB-fisherman.webp` },
      { title: "Working in Care", subtitle: "Morning rounds", paletteIdx: 9, pages: 5, author: "Teru", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classB-caregiver.webp` },
      { title: "Mornings as a Pastry Chef", subtitle: "Finishing the cake", paletteIdx: 4, pages: 6, author: "Aki", authorColor: "#C7565E", cover: `${COVERS_DIR}/classB-patissier.webp` },
    ],
  },
  {
    title: "Class 3-C",
    count: 19,
    books: [
      { title: "Life as an Illustrator", subtitle: "One last drawing before the deadline", paletteIdx: 4, pages: 5, author: "Lin", authorColor: "#C7565E", cover: `${COVERS_DIR}/classC-illustrator.webp` },
      { title: "Back Home, Back to Farming", subtitle: "Standing in the rice fields", paletteIdx: 2, pages: 4, author: "Sato", authorColor: "#A9774D", cover: `${COVERS_DIR}/classC-rice-farmer.webp` },
      { title: "Becoming a Midwife", subtitle: "Night shift at the maternity ward", paletteIdx: 8, pages: 6, author: "Mai", authorColor: "#B85478", cover: `${COVERS_DIR}/classC-midwife.webp` },
      { title: "Days as an IT Engineer", subtitle: "Working from the window", paletteIdx: 1, pages: 4, author: "Yo", authorColor: "#3F6F4F", cover: `${COVERS_DIR}/classC-it-engineer.webp` },
      { title: "Opening a Gift Shop", subtitle: "Before the doors open", paletteIdx: 0, pages: 8, author: "Emi", authorColor: "#D97757", cover: `${COVERS_DIR}/classC-zakka-shop.webp` },
      { title: "Teaching P.E. at High School", subtitle: "Morning assembly on the field", paletteIdx: 6, pages: 5, author: "Rika", authorColor: "#C99C42", cover: `${COVERS_DIR}/classC-pe-teacher.webp` },
      { title: "Working at City Hall", subtitle: "A day at the service window", paletteIdx: 3, pages: 6, author: "Ichi", authorColor: "#7A5AE0", cover: `${COVERS_DIR}/classC-city-hall.webp` },
    ],
  },
];

export function ShelfScene({ embedded = false, locale = "ja" }: { embedded?: boolean; locale?: Locale }) {
  const en = locale === "en";
  const stages = en ? STAGES_EN : STAGES_JA;
  const featuredBooks = en ? FEATURED_BOOKS_EN : FEATURED_BOOKS_JA;
  const classRows = en ? CLASS_ROWS_EN : CLASS_ROWS_JA;
  const [filled, setFilled] = useState(0);
  const [stage, setStage] = useState(0);

  useEffect(() => {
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
  }, [stages.length, featuredBooks.length]);

  const progress = Math.min(1, stage / stages.length);
  const currentBook = featuredBooks[filled % featuredBooks.length];

  return (
    <div
      className="omoide"
      style={{
        width: "100%",
        minHeight: "100%",
        background: "linear-gradient(180deg, var(--bg) 0%, var(--paper) 100%)",
        padding: embedded ? "0" : "40px 48px 60px",
        color: "var(--ink)",
        fontFamily: "var(--font-body)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {!embedded && (
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 36, position: "relative", zIndex: 2, flexWrap: "wrap", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <svg width="22" height="22" viewBox="0 0 22 22">
              <rect x="2" y="3" width="9" height="16" rx="1" fill="var(--ink)" />
              <rect x="11" y="3" width="9" height="16" rx="1" fill="var(--accent)" />
            </svg>
            <div>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 600 }}>
                omoide<span style={{ color: "var(--accent)" }}>·</span>ehon
              </div>
              <div style={{ fontSize: 10, color: "var(--ink-3)", fontFamily: "var(--font-mono)", letterSpacing: ".15em", marginTop: 2 }}>SHARED BOOKSHELF · 1998 REUNION</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
            <div style={{ fontSize: 12, color: "var(--ink-2)" }}>
              <strong style={{ color: "var(--ink)", fontSize: 18, fontFamily: "var(--font-display)" }}>{65 + filled}</strong>
              <span style={{ marginLeft: 6 }}>{en ? "books" : "冊"}</span>
            </div>
            <div style={{ width: 1, height: 22, background: "var(--line)" }} />
            <div style={{ fontSize: 12, color: "var(--ink-2)" }}>
              <strong style={{ color: "var(--ink)", fontSize: 18, fontFamily: "var(--font-display)" }}>3</strong>
              <span style={{ marginLeft: 6 }}>{en ? "classes" : "クラス"}</span>
            </div>
            <button style={{ padding: "9px 16px", borderRadius: 999, background: "var(--accent)", color: "#fff", border: 0, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
              {en ? "+ Make a book" : "＋ 絵本をつくる"}
            </button>
          </div>
        </header>
      )}

      <div className="omoide-grid-shelf" style={{ display: "grid", gridTemplateColumns: "360px 1fr", gap: 36, position: "relative", zIndex: 2 }}>
        <Workshop title={currentBook.title} stage={stage} stages={stages} paletteIdx={currentBook.paletteIdx} progress={progress} cover={currentBook.cover} locale={locale} />

        <div style={{ display: "flex", flexDirection: "column", gap: 36, minWidth: 0 }}>
          <FeaturedRow books={featuredBooks} filledCount={filled} activeIdx={-1} locale={locale} />
          {classRows.map((row, i) => (
            <ClassRow key={i} title={row.title} count={row.count} books={row.books} locale={locale} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ShelfSection({ copy }: { copy: Copy }) {
  const ja = copy.locale === "ja";
  return (
    <section id="shelf" className="omoide-pad" style={{ padding: "88px 56px", background: "var(--bg)", position: "relative", overflow: "hidden" }}>
      <div style={{ maxWidth: 1320, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 36, gap: 32, flexWrap: "wrap" }}>
          <div>
            <div className="eyebrow" style={{ marginBottom: 12 }}>
              {ja ? "共有本棚" : "Shared shelf"}
            </div>
            <h2 style={{ fontSize: 44, margin: "0 0 12px", maxWidth: 720, lineHeight: 1.2, textWrap: "balance" }}>{ja ? "皆の人生が1冊ずつ、本棚に並んでいく。" : "One by one, the books fill the shelf."}</h2>
            <p style={{ fontSize: 16, color: "var(--ink-2)", margin: 0, maxWidth: 540, lineHeight: 1.65 }}>
              {ja
                ? "工房で生まれた絵本は「みんなの絵本」に。みんなが書いた1冊は、誰かの本棚にも届く。"
                : 'Each book leaves the workshop and lands on "Everyone\'s Books." One book reaches many shelves.'}
            </p>
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: ".15em", color: "var(--ink-3)" }}>
            {ja ? "1998年 3年同期会 · 65冊" : "Class of '98 Reunion · 65 books"}
          </div>
        </div>
        <div className="omoide-shelf-card" style={{ borderRadius: 24, background: "var(--paper)", border: "1px solid var(--line-2)", boxShadow: "var(--shadow-2)", padding: "40px 40px 44px" }}>
          <ShelfScene embedded={true} locale={copy.locale} />
        </div>
      </div>
    </section>
  );
}
