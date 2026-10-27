"use client";

// Header / nav + language switch + logo.
// Ported from the handoff (components/sections.jsx). CTA links are wired to the
// real app routes (/shelf/new) instead of inert buttons.

import type { CSSProperties } from "react";
import { writeLocaleCookie } from "@/lib/clientLocale";
import type { Copy, Locale } from "./copy";

export const SHELF_NEW_HREF = "/shelf/new";

const navLinkStyle: CSSProperties = { color: "var(--ink-2)", textDecoration: "none", fontWeight: 500 };

export function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden>
      <rect x="2" y="3" width="9" height="16" rx="1" fill="var(--ink)" />
      <rect x="11" y="3" width="9" height="16" rx="1" fill="var(--accent)" />
      <line x1="11" y1="3" x2="11" y2="19" stroke="var(--paper)" strokeWidth="0.5" />
    </svg>
  );
}

export function LangSwitch({ lang, setLang }: { lang: Locale; setLang: (l: Locale) => void }) {
  return (
    <div style={{ display: "inline-flex", borderRadius: 999, border: "1px solid var(--line)", padding: 3, gap: 2, background: "var(--paper)" }}>
      {(["ja", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-label={l === "ja" ? "日本語" : "English"}
          aria-pressed={lang === l}
          onClick={() => {
            if (l === lang) return;
            setLang(l);
            writeLocaleCookie(l);
            // The landing pages have canonical locale-specific URLs. Navigating
            // keeps the document lang/metadata and the client-rendered LP copy
            // in sync instead of changing only the visible body text.
            window.location.assign(l === "en" ? "/en" : "/");
          }}
          style={{
            padding: "10px 12px",
            borderRadius: 999,
            border: 0,
            cursor: "pointer",
            background: lang === l ? "var(--ink)" : "transparent",
            color: lang === l ? "var(--paper)" : "var(--ink-2)",
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: ".05em",
            fontFamily: "var(--font-mono)",
            textTransform: "uppercase",
            transition: "all .15s",
          }}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function LPNav({
  copy,
  lang,
  setLang,
  variant = "default",
}: {
  copy: Copy;
  lang: Locale;
  setLang: (l: Locale) => void;
  variant?: "default" | "border" | "solid";
}) {
  return (
    <header
      className="omoide-pad omoide-lp-header"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "20px 56px",
        borderBottom: variant === "border" ? "1px solid var(--line-2)" : "none",
        background: variant === "solid" ? "rgba(250,247,242,.85)" : "transparent",
        backdropFilter: variant === "solid" ? "blur(8px)" : "none",
        position: variant === "solid" ? "sticky" : "relative",
        top: 0,
        zIndex: 20,
      }}
    >
      <a href={lang === "en" ? "/en" : "/"} style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "var(--ink)" }}>
        <Logo />
        <div style={{ fontFamily: "var(--font-display)", fontSize: 18, letterSpacing: ".02em" }}>
          omoide<span style={{ color: "var(--accent)" }}>·</span>ehon
        </div>
      </a>
      <div className="omoide-lp-language"><LangSwitch lang={lang} setLang={setLang} /></div>
      <nav className="omoide-lp-nav" aria-label={lang === "ja" ? "メインナビゲーション" : "Main navigation"} style={{ display: "flex", gap: 28, alignItems: "center", fontSize: 13, color: "var(--ink-2)" }}>
        <a href="#how" style={navLinkStyle}>
          {copy.nav.howItWorks}
        </a>
        <a href="#plans" style={navLinkStyle}>
          {copy.nav.plans}
        </a>
        <a href="#share" style={navLinkStyle}>
          {copy.nav.samples}
        </a>
        <a href="#faq" style={navLinkStyle}>
          {copy.nav.faq}
        </a>
        <a className="btn btn-primary" href={SHELF_NEW_HREF} style={{ padding: "10px 18px", fontSize: 13, textDecoration: "none" }}>
          {copy.nav.start}
        </a>
      </nav>
    </header>
  );
}
