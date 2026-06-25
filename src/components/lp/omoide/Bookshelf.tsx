"use client";

// Variant C hero bookshelf: a row of decorative spines + the active book open
// in the middle, sitting on a wooden shelf. Ported from the handoff
// (components/lp-variants.jsx).

import type { Locale } from "./copy";
import { Book } from "./Book";

function Spine({ c, t, h = 220, className }: { c: string; t: string; h?: number; className?: string }) {
  return (
    <div
      className={className}
      style={{
        width: 48,
        height: h,
        background: c,
        borderRadius: "2px 2px 0 0",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "12px 4px",
        boxShadow: "inset 4px 0 8px -4px rgba(0,0,0,.25), inset -4px 0 8px -4px rgba(0,0,0,.25), 0 -4px 8px -4px rgba(31,27,22,.2)",
        cursor: "pointer",
        transition: "transform .2s",
        flexShrink: 0,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "translateY(-8px)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "translateY(0)";
      }}
    >
      <div style={{ writingMode: "vertical-rl", color: "#fff", fontFamily: "var(--font-display)", fontSize: 14, letterSpacing: ".05em", textShadow: "0 1px 0 rgba(0,0,0,.3)" }}>
        {t}
      </div>
    </div>
  );
}

export function Bookshelf({ lang, autoFlip = true }: { lang: Locale; autoFlip?: boolean }) {
  const ja = lang === "ja";
  const spines = [
    { c: "var(--accent)", t: ja ? "夏休み" : "Summer" },
    { c: "var(--leaf)", t: ja ? "卒業式" : "Graduation" },
    { c: "var(--gold)", t: ja ? "文化祭" : "Festival" },
    { c: "var(--ink-2)", t: ja ? "修学旅行" : "Field trip" },
    { c: "var(--accent-2)", t: ja ? "部活" : "Club" },
  ];
  return (
    <div className="omoide-bookshelf-wrap" style={{ marginTop: 16, position: "relative", maxWidth: 1180, marginLeft: "auto", marginRight: "auto" }}>
      <div
        className="omoide-hero-shelf-row"
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          gap: 18,
          padding: "16px 40px 8px",
          background: "linear-gradient(180deg, transparent, var(--paper-2))",
          borderRadius: 24,
          position: "relative",
        }}
      >
        {spines.slice(0, 2).map((b, i) => (
          <Spine key={i} c={b.c} t={b.t} h={220 + i * 14} className="omoide-hide-sm" />
        ))}
        <div className="omoide-book-hero" style={{ width: 520, maxWidth: "100%", flex: "0 1 520px", margin: "0 8px", animation: "float-y 6s ease-in-out infinite" }}>
          <Book width={520} height={340} locale={lang} autoFlip={autoFlip} controls={false} />
        </div>
        {spines.slice(2).map((b, i) => (
          <Spine key={i} c={b.c} t={b.t} h={210 + (i + 1) * 12} className="omoide-hide-sm" />
        ))}
      </div>
      <div style={{ height: 14, background: "linear-gradient(180deg, var(--ink-2), var(--ink))", borderRadius: 2, boxShadow: "0 6px 20px -8px rgba(31,27,22,.5)" }} />
      <div style={{ height: 4, marginTop: 2, background: "var(--ink-2)", opacity: 0.3, borderRadius: 2 }} />
    </div>
  );
}
