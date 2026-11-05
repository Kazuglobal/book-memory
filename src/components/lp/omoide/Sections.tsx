"use client";

// Presentational LP sections: HowItWorks, StylesSection, Testimonials, CtaBand,
// Footer. Ported from the handoff (sections.jsx / lp-variants.jsx).

import { useState, type CSSProperties } from "react";
import { localizedPathname } from "@/lib/localeResolution";
import type { Copy } from "./copy";
import { Logo } from "./Nav";

export function HowItWorks({ copy }: { copy: Copy }) {
  return (
    <section id="how" className="omoide-pad" style={{ padding: "88px 56px", background: "var(--paper)" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <div className="eyebrow" style={{ marginBottom: 12 }}>
          {copy.how.eyebrow}
        </div>
        <h2 style={{ fontSize: 44, margin: "0 0 64px", maxWidth: 700, textWrap: "balance" }}>{copy.how.title}</h2>
        <div className="omoide-grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 32 }}>
          {copy.how.steps.map((s, i) => (
            <div key={i} style={{ padding: 28, borderRadius: 16, background: "var(--bg)", border: "1px solid var(--line-2)", position: "relative" }}>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--accent-2)", letterSpacing: ".2em", marginBottom: 20, fontWeight: 600 }}>{s.n}</div>
              <h3 style={{ fontSize: 22, margin: "0 0 12px" }}>{s.t}</h3>
              <p style={{ fontSize: 14, color: "var(--ink-2)", margin: 0, lineHeight: 1.7 }}>{s.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// Style sample tiles — same shiba motif rendered in six illustration styles.
// Generated with scripts/generate-lp-book-images.mjs (OpenAI gpt-image-2).
const STYLE_TILE_IMAGES = [
  "/lp/styles/01-watercolor.webp",
  "/lp/styles/02-storybook.webp",
  "/lp/styles/03-showa-retro.webp",
  "/lp/styles/04-ukiyoe.webp",
  "/lp/styles/05-manga.webp",
  "/lp/styles/06-oil.webp",
];

export function StylesSection({ copy, variant = "light" }: { copy: Copy; variant?: "light" | "dark" }) {
  const [sel, setSel] = useState(0);
  const isDark = variant === "dark";
  return (
    <section className="omoide-pad" style={{ padding: "88px 56px", background: isDark ? "var(--ink)" : "var(--bg)", color: isDark ? "var(--paper)" : "var(--ink)" }}>
      <div className="omoide-grid-2" style={{ maxWidth: 1180, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: 64, alignItems: "center" }}>
        <div>
          <div className="eyebrow" style={{ marginBottom: 12, color: isDark ? "rgba(253,250,243,.6)" : undefined }}>
            {copy.styles.eyebrow}
          </div>
          <h2 style={{ fontSize: 44, margin: "0 0 16px", textWrap: "balance" }}>{copy.styles.title}</h2>
          <p style={{ fontSize: 15, opacity: 0.7, maxWidth: 380, lineHeight: 1.7, marginBottom: 12 }}>
            {copy.locale === "ja"
              ? "あなたの思い出のトーンに合わせて、12のタッチから選べます。同じ物語でも、絵が変わると、別の記憶になる。"
              : "Pick from twelve illustration styles to match the mood. The same story changes color, depending on which brush you reach for."}
          </p>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: ".08em", color: isDark ? "rgba(253,250,243,.45)" : "var(--ink-3)", marginBottom: 24 }}>
            {copy.locale === "ja" ? "見本は代表的な6スタイルを掲載" : "Shown: 6 of the 12 sample styles"}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxWidth: 380 }}>
            {copy.styles.items.map((s, i) => (
              <button
                key={i}
                onClick={() => setSel(i)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 999,
                  border: "1px solid " + (sel === i ? (isDark ? "var(--paper)" : "var(--ink)") : isDark ? "rgba(253,250,243,.2)" : "var(--line)"),
                  background: sel === i ? (isDark ? "var(--paper)" : "var(--ink)") : "transparent",
                  color: sel === i ? (isDark ? "var(--ink)" : "var(--paper)") : isDark ? "var(--paper)" : "var(--ink-2)",
                  fontSize: 12,
                  cursor: "pointer",
                  fontWeight: 500,
                  transition: "all .15s",
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="omoide-style-tiles" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
          {copy.styles.items.slice(0, 6).map((s, i) => (
            <div
              key={i}
              style={{
                aspectRatio: "1/1.2",
                borderRadius: 12,
                overflow: "hidden",
                background: isDark ? "rgba(253,250,243,.05)" : "var(--paper-2)",
                border: "1px solid " + (isDark ? "rgba(253,250,243,.1)" : "var(--line)"),
                position: "relative",
                padding: 14,
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
                transform: sel === i ? "scale(1.05)" : "scale(1)",
                transition: "transform .25s",
              }}
            >
              <img
                src={STYLE_TILE_IMAGES[i]}
                alt={s}
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
              />
              <div
                aria-hidden
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: "52%",
                  background: "linear-gradient(180deg, transparent, rgba(20,16,12,.62))",
                  pointerEvents: "none",
                }}
              />
              <div style={{ position: "relative", fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: ".1em", color: "rgba(253,250,243,.8)" }}>
                {String(i + 1).padStart(2, "0")}
              </div>
              <div style={{ position: "relative", fontFamily: "var(--font-display)", fontSize: 18, marginTop: 2, color: "#FDFAF3", textShadow: "0 1px 6px rgba(20,16,12,.45)" }}>{s}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Testimonials({ copy, variant = "light" }: { copy: Copy; variant?: "light" | "dark" }) {
  const t = copy.testimonials;
  if (!t) return null;
  const isDark = variant === "dark";
  return (
    <section className="omoide-pad" style={{ padding: "100px 56px", background: isDark ? "var(--ink)" : "var(--bg)", color: isDark ? "var(--paper)" : "var(--ink)", position: "relative", overflow: "hidden" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 48, gap: 32, flexWrap: "wrap" }}>
          <div>
            <div className="eyebrow" style={{ marginBottom: 12, color: isDark ? "rgba(253,250,243,.6)" : undefined }}>
              {t.eyebrow}
            </div>
            <h2 style={{ fontSize: 40, margin: 0, maxWidth: 640, lineHeight: 1.2, textWrap: "balance" }}>{t.title}</h2>
          </div>
          <div style={{ display: "flex", gap: 36 }}>
            {t.stats.map((s, i) => (
              <div key={i}>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 32, lineHeight: 1, color: isDark ? "var(--accent)" : "var(--ink)" }}>{s.n}</div>
                <div style={{ fontSize: 11, color: isDark ? "rgba(253,250,243,.6)" : "var(--ink-3)", fontFamily: "var(--font-mono)", letterSpacing: ".08em", marginTop: 6 }}>{s.l}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="omoide-grid-2" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 20 }}>
          {t.items.map((item, i) => (
            <div
              key={i}
              style={{
                padding: 28,
                borderRadius: 18,
                background: isDark ? "rgba(253,250,243,.04)" : "var(--paper)",
                border: "1px solid " + (isDark ? "rgba(253,250,243,.08)" : "var(--line-2)"),
                display: "flex",
                flexDirection: "column",
                gap: 18,
                position: "relative",
                overflow: "hidden",
              }}
            >
              <div style={{ position: "absolute", top: 8, right: 18, fontFamily: "var(--font-display)", fontSize: 72, lineHeight: 1, color: item.color, opacity: 0.25 }}>&quot;</div>
              <p style={{ fontFamily: "var(--font-display)", fontSize: 17, lineHeight: 1.7, margin: 0, color: isDark ? "var(--paper)" : "var(--ink)", letterSpacing: ".01em" }}>{item.txt}</p>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: "auto" }}>
                <div style={{ width: 40, height: 40, borderRadius: "50%", background: item.color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-display)", fontSize: 16, flexShrink: 0 }}>
                  {item.name[0]}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</div>
                  <div style={{ fontSize: 11, color: isDark ? "rgba(253,250,243,.55)" : "var(--ink-3)" }}>{item.role}</div>
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 10,
                    color: isDark ? "rgba(253,250,243,.5)" : "var(--ink-3)",
                    letterSpacing: ".06em",
                    textAlign: "right",
                    flexShrink: 0,
                    borderLeft: "1px solid " + (isDark ? "rgba(253,250,243,.15)" : "var(--line)"),
                    paddingLeft: 12,
                  }}
                >
                  📖
                  <br />
                  {item.book}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CtaBand({ copy, variant = "default", primaryHref }: { copy: Copy; variant?: "default" | "warm"; primaryHref: string }) {
  const isWarm = variant === "warm";
  const ja = copy.locale === "ja";
  return (
    <section className="omoide-pad" style={{ padding: "80px 56px", background: isWarm ? "var(--accent-soft)" : "var(--ink)", color: isWarm ? "var(--ink)" : "var(--paper)", textAlign: "center", position: "relative", overflow: "hidden" }}>
      <div style={{ maxWidth: 720, margin: "0 auto", position: "relative", zIndex: 1 }}>
        <h2 style={{ fontSize: 56, margin: "0 0 16px", lineHeight: 1.15, textWrap: "balance" }}>
          {ja ? "もういちど、" : "Open it"}
          <span style={{ fontStyle: "italic", color: isWarm ? "var(--accent-2)" : "var(--accent)", whiteSpace: ja ? "nowrap" : "normal" }}>{ja ? "あの日をひらく。" : " all over again."}</span>
        </h2>
        <p style={{ fontSize: 16, opacity: 0.8, margin: "0 0 32px", maxWidth: 480, marginInline: "auto" }}>
          {ja ? "今日のあなたが、あの日のあなたに、贈れる絵本。約3分のインタビューから始まります。" : "Your story, illustrated and yours to keep. Just answer a few questions to get started."}
        </p>
        <a className="btn btn-accent" href={primaryHref} style={{ padding: "18px 32px", fontSize: 15, textDecoration: "none" }}>
          {copy.hero.ctaPrimary} →
        </a>
      </div>
    </section>
  );
}

// 44px tall tap targets; the row gap is dropped so wrapped rows stay compact.
const footerLinkStyle: CSSProperties = {
  color: "inherit",
  textDecoration: "none",
  display: "inline-flex",
  alignItems: "center",
  minHeight: 44,
};

export function Footer({ copy }: { copy: Copy }) {
  // Localized legal/support routes: the app ships dedicated /en/* pages, so EN
  // visitors must land on the English versions rather than the Japanese ones.
  // localizedPathname is the single source of truth for which routes actually
  // have an /en twin — blindly prefixing produced a 404 for /en/library, which
  // does not exist (the funnel is unprefixed and takes its language from the
  // NEXT_LOCALE cookie).
  const ja = copy.locale === "ja";
  const localized = (path: string) => localizedPathname(path, copy.locale);
  return (
    <footer className="omoide-pad" style={{ padding: "60px 56px 40px", borderTop: "1px solid var(--line-2)" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Logo />
          <div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 16 }}>{copy.brand}</div>
            <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>{copy.foot.tag}</div>
          </div>
        </div>
        <nav style={{ display: "flex", columnGap: 18, fontSize: 12, color: "var(--ink-3)", fontFamily: "var(--font-mono)", flexWrap: "wrap" }}>
          <a href={localized("/library")} style={footerLinkStyle}>
            {ja ? "マイライブラリ" : "My Library"}
          </a>
          <a href={localized("/legal/privacy")} style={footerLinkStyle}>
            {ja ? "プライバシー" : "Privacy"}
          </a>
          <a href={localized("/legal")} style={footerLinkStyle}>
            {ja ? "特定商取引法" : "Commerce law"}
          </a>
          <a href={localized("/legal/terms")} style={footerLinkStyle}>
            {ja ? "利用規約" : "Terms"}
          </a>
          <a href={localized("/support")} style={footerLinkStyle}>
            {ja ? "サポート" : "Support"}
          </a>
        </nav>
        <div style={{ fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--font-mono)" }}>© {new Date().getFullYear()} {copy.brand}</div>
      </div>
    </footer>
  );
}
