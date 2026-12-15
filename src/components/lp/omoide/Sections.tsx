"use client";

// Presentational LP sections aligned to the ShelfArchive editorial language:
// HowItWorks (cobalt volume-ruler ledger), StylesSection (CoverFace specimen
// plates), CtaBand (halftone kanji bookend), and Footer (editorial colophon).

import { useState, type CSSProperties } from "react";
import { localizedPathname } from "@/lib/localeResolution";
import type { Copy } from "./copy";
import { Logo } from "./Nav";
import { ArchiveEyebrow, ArchiveReveal } from "./ArchiveMotion";

export function HowItWorks({ copy }: { copy: Copy }) {
  const ja = copy.locale === "ja";
  return (
    <section
      id="how"
      className="omoide-pad"
      style={{
        padding: "84px 56px",
        background: "var(--paper)",
        borderBottom: "1px solid var(--line)",
        position: "relative",
      }}
    >
      <div style={{ maxWidth: 1240, margin: "0 auto" }}>
        <ArchiveReveal>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              flexWrap: "wrap",
              gap: 24,
              marginBottom: 44,
            }}
          >
            <div>
              <ArchiveEyebrow index="01" label={copy.how.eyebrow} />
              <h2 style={{ fontSize: 40, margin: 0, maxWidth: 680, textWrap: "balance" }}>
                {copy.how.title}
              </h2>
            </div>
            <span className="lp-box">
              {ja ? "NO.01 — NO.03" : "STEPS 01 — 03"}
            </span>
          </div>
        </ArchiveReveal>

        {/* Cobalt ruler mirroring ShelfArchive VolumeRuler */}
        <div className="lp-step-ruler" aria-hidden="true">
          {copy.how.steps.map((s) => (
            <div key={s.n} className="lp-step-tick">
              NO.{s.n}
            </div>
          ))}
        </div>

        <div className="lp-step-ledger">
          {copy.how.steps.map((s, i) => (
            <ArchiveReveal key={s.n} delayMs={i * 90} className="lp-step-cell">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 20,
                  color: "var(--cobalt)",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: "0.18em",
                  }}
                >
                  NO.{s.n}
                </span>
                <span aria-hidden="true" style={{ width: 18, height: 1, background: "var(--cobalt)" }} />
              </div>
              <h3 style={{ fontSize: 22, margin: "0 0 12px", color: "var(--ink)" }}>{s.t}</h3>
              <p style={{ fontSize: 14, color: "var(--ink-2)", margin: 0, lineHeight: 1.8 }}>{s.d}</p>
            </ArchiveReveal>
          ))}
        </div>
      </div>
    </section>
  );
}

// Style sample tiles — same shiba motif rendered in six illustration styles.
const STYLE_TILE_IMAGES = [
  "/lp/styles/01-watercolor.webp",
  "/lp/styles/02-storybook.webp",
  "/lp/styles/03-showa-retro.webp",
  "/lp/styles/04-ukiyoe.webp",
  "/lp/styles/05-manga.webp",
  "/lp/styles/06-oil.webp",
];

export function StylesSection({ copy }: { copy: Copy; variant?: "light" | "dark" }) {
  const [sel, setSel] = useState(0);
  const ja = copy.locale === "ja";
  return (
    <section
      className="omoide-pad"
      style={{
        padding: "88px 56px",
        background: "var(--bg)",
        color: "var(--ink)",
        borderBottom: "1px solid var(--line)",
        position: "relative",
      }}
    >
      <div
        className="omoide-grid-2"
        style={{
          maxWidth: 1240,
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "0.95fr 1.25fr",
          gap: 64,
          alignItems: "center",
        }}
      >
        <ArchiveReveal>
          <ArchiveEyebrow index="04" label={copy.styles.eyebrow} />
          <h2 style={{ fontSize: 40, margin: "0 0 16px", textWrap: "balance" }}>{copy.styles.title}</h2>
          <p style={{ fontSize: 15, color: "var(--ink-2)", maxWidth: 420, lineHeight: 1.8, margin: "0 0 12px" }}>
            {ja
              ? "あなたの思い出のトーンに合わせて、12のタッチから選べます。同じ物語でも、絵が変わると、別の記憶になる。"
              : "Pick from twelve illustration styles to match the mood. The same story changes color, depending on which brush you reach for."}
          </p>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              letterSpacing: "0.1em",
              color: "var(--ink-3)",
              marginBottom: 24,
            }}
          >
            {ja ? "見本は代表的な6スタイルを掲載" : "Shown: 6 of the 12 sample styles"}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxWidth: 420 }}>
            {copy.styles.items.map((s, i) => {
              const active = sel === i;
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSel(i)}
                  style={{
                    minHeight: 36,
                    padding: "7px 13px",
                    borderRadius: 2,
                    border: "1px solid " + (active ? "var(--cobalt)" : "var(--line)"),
                    background: active ? "var(--cobalt)" : "var(--paper)",
                    color: active ? "var(--paper)" : "var(--ink-2)",
                    fontSize: 12,
                    cursor: "pointer",
                    fontWeight: 600,
                    letterSpacing: "0.04em",
                    transition:
                      "background-color 0.25s var(--ease), color 0.25s var(--ease), border-color 0.25s var(--ease)",
                  }}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </ArchiveReveal>

        <ArchiveReveal delayMs={100}>
          <div
            className="omoide-style-tiles"
            style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}
          >
            {copy.styles.items.slice(0, 6).map((s, i) => {
              const active = sel === i;
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSel(i)}
                  className="lp-plate"
                  data-selected={active ? "true" : "false"}
                >
                  <img
                    src={STYLE_TILE_IMAGES[i]}
                    alt={s}
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                  {/* Cobalt volume tag mirroring CoverFace .coverBadge */}
                  <span
                    style={{
                      position: "absolute",
                      zIndex: 3,
                      top: 10,
                      right: 10,
                      padding: "2px 6px",
                      background: active ? "var(--cobalt)" : "var(--paper)",
                      color: active ? "var(--paper)" : "var(--cobalt)",
                      border: "1px solid var(--cobalt)",
                      fontFamily: "var(--font-mono)",
                      fontSize: 10,
                      fontWeight: 600,
                      letterSpacing: "0.1em",
                      lineHeight: 1.3,
                      transition: "background-color 0.25s var(--ease), color 0.25s var(--ease)",
                    }}
                  >
                    NO.{String(i + 1).padStart(2, "0")}
                  </span>
                  {/* White archival label mirroring CoverFace .coverLabel */}
                  <span
                    style={{
                      position: "absolute",
                      zIndex: 3,
                      left: 10,
                      right: 10,
                      bottom: 10,
                      padding: "8px 10px",
                      background: "var(--paper)",
                      color: "var(--ink)",
                      boxShadow: "0 6px 18px -10px rgba(20, 16, 10, 0.45)",
                      display: "grid",
                      gap: 2,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-sans)",
                        fontSize: 9,
                        fontWeight: 600,
                        letterSpacing: "0.14em",
                        color: "var(--cobalt)",
                        textTransform: "uppercase",
                      }}
                    >
                      {copy.brand}
                    </span>
                    <span
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 15,
                        fontWeight: 700,
                        lineHeight: 1.25,
                      }}
                    >
                      {s}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </ArchiveReveal>
      </div>
    </section>
  );
}

export function Testimonials({ copy, variant = "light" }: { copy: Copy; variant?: "light" | "dark" }) {
  const t = copy.testimonials;
  if (!t) return null;
  const isDark = variant === "dark";
  return (
    <section
      className="omoide-pad"
      style={{
        padding: "88px 56px",
        background: isDark ? "var(--ink)" : "var(--bg)",
        color: isDark ? "var(--paper)" : "var(--ink)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            marginBottom: 48,
            gap: 32,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div className="eyebrow" style={{ marginBottom: 12 }}>
              {t.eyebrow}
            </div>
            <h2 style={{ fontSize: 40, margin: 0, maxWidth: 640, lineHeight: 1.2, textWrap: "balance" }}>
              {t.title}
            </h2>
          </div>
        </div>
      </div>
    </section>
  );
}

export function CtaBand({
  copy,
  primaryHref,
}: {
  copy: Copy;
  variant?: "default" | "warm";
  primaryHref: string;
}) {
  const ja = copy.locale === "ja";
  return (
    <section
      className="omoide-pad"
      style={{
        padding: "96px 56px",
        background: "var(--bg)",
        color: "var(--ink)",
        textAlign: "center",
        position: "relative",
        overflow: "clip",
        borderTop: "1px solid var(--line)",
      }}
    >
      {/* Halftone vertical kanji bookend echoing the hero ShelfArchive */}
      {ja && (
        <>
          <p className="lp-kanji" aria-hidden="true" style={{ top: 28, left: "3%" }}>
            思い出
          </p>
          <p className="lp-kanji" aria-hidden="true" style={{ top: 18, right: "3%" }}>
            の本棚
          </p>
        </>
      )}

      <ArchiveReveal style={{ maxWidth: 680, margin: "0 auto", position: "relative", zIndex: 1 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 12, marginBottom: 18, color: "var(--cobalt)" }}>
          <span aria-hidden="true" style={{ width: 28, height: 1, background: "var(--cobalt)" }} />
          <span className="eyebrow">{copy.brand}</span>
          <span aria-hidden="true" style={{ width: 28, height: 1, background: "var(--cobalt)" }} />
        </div>
        <h2 style={{ fontSize: 48, margin: "0 0 18px", lineHeight: 1.18, textWrap: "balance" }}>
          {ja ? "もういちど、" : "Open it"}
          <span style={{ color: "var(--cobalt)", whiteSpace: ja ? "nowrap" : "normal" }}>
            {ja ? "あの日をひらく。" : " all over again."}
          </span>
        </h2>
        <p style={{ fontSize: 15.5, color: "var(--ink-2)", margin: "0 auto 32px", maxWidth: 460, lineHeight: 1.8 }}>
          {ja
            ? "今日のあなたが、あの日のあなたに、贈れる絵本。約3分のインタビューから始まります。"
            : "Your story, illustrated and yours to keep. Just answer a few questions to get started."}
        </p>
        <a
          className="btn btn-accent"
          href={primaryHref}
          style={{ padding: "16px 34px", fontSize: 14, textDecoration: "none" }}
        >
          {copy.hero.ctaPrimary} →
        </a>
      </ArchiveReveal>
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
  const ja = copy.locale === "ja";
  const localized = (path: string) => localizedPathname(path, copy.locale);
  return (
    <footer
      className="omoide-pad"
      style={{
        padding: "48px 56px 36px",
        background: "var(--paper)",
        borderTop: "1px solid var(--line)",
      }}
    >
      <div
        style={{
          maxWidth: 1240,
          margin: "0 auto",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 20,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Logo />
          <div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
              {copy.brand}
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2, letterSpacing: "0.06em" }}>
              {copy.foot.tag}
            </div>
          </div>
        </div>
        <nav
          aria-label={ja ? "フッターナビゲーション" : "Footer navigation"}
          style={{
            display: "flex",
            columnGap: 20,
            fontSize: 12,
            color: "var(--ink-3)",
            fontFamily: "var(--font-mono)",
            flexWrap: "wrap",
          }}
        >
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
        <div style={{ fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--font-mono)" }}>
          © {new Date().getFullYear()} {copy.brand}
        </div>
      </div>
    </footer>
  );
}
