"use client";

// Editorial header mirroring ShelfArchive's .topbar: translucent archive paper,
// cobalt hairline brand lockup, crisp 1px JA/EN toggle, and sharp cobalt CTA.

import type { CSSProperties } from "react";
import { writeLocaleCookie } from "@/lib/clientLocale";
import type { Copy, Locale } from "./copy";

export const SHELF_NEW_HREF = "/shelf/new";

const navLinkStyle: CSSProperties = {
  color: "var(--ink-2)",
  textDecoration: "none",
  fontWeight: 600,
  fontSize: 12,
  letterSpacing: "0.1em",
};

export function Logo() {
  return (
    <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden>
      <rect x="2" y="3" width="9" height="16" rx="1" fill="var(--ink)" />
      <rect x="11" y="3" width="9" height="16" rx="1" fill="var(--cobalt)" />
      <line x1="11" y1="3" x2="11" y2="19" stroke="var(--paper)" strokeWidth="0.7" />
    </svg>
  );
}

export function LangSwitch({ lang, setLang }: { lang: Locale; setLang: (l: Locale) => void }) {
  return (
    <div
      style={{
        display: "inline-flex",
        borderRadius: 2,
        border: "1px solid var(--line)",
        padding: 2,
        gap: 2,
        background: "var(--paper)",
      }}
    >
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
            // Canonical locale-specific URLs: navigate to keep document lang/metadata synced.
            window.location.assign(l === "en" ? "/en" : "/");
          }}
          style={{
            minHeight: 34,
            padding: "6px 11px",
            borderRadius: 1,
            border: 0,
            cursor: "pointer",
            background: lang === l ? "var(--cobalt)" : "transparent",
            color: lang === l ? "var(--paper)" : "var(--ink-2)",
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: "0.12em",
            fontFamily: "var(--font-mono)",
            textTransform: "uppercase",
            transition: "background-color 0.25s var(--ease), color 0.25s var(--ease)",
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
  variant = "solid",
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
        padding: "11px 56px",
        borderBottom: "1px solid var(--line)",
        background: variant === "solid" ? "rgba(236, 232, 224, 0.92)" : "transparent",
        backdropFilter: variant === "solid" ? "blur(10px)" : "none",
        position: variant === "solid" ? "sticky" : "relative",
        top: 0,
        zIndex: 30,
      }}
    >
      <a
        href={lang === "en" ? "/en" : "/"}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          textDecoration: "none",
          color: "var(--cobalt)",
          flexShrink: 0,
        }}
      >
        <Logo />
        <span
          style={{
            fontFamily: "var(--font-sans)",
            fontWeight: 700,
            fontSize: 14,
            letterSpacing: "0.14em",
            color: "var(--ink)",
            whiteSpace: "nowrap",
          }}
        >
          {copy.brand}
        </span>
        <span
          className="omoide-hide-md"
          aria-hidden="true"
          style={{ width: 24, height: 1, background: "var(--cobalt)", opacity: 0.75 }}
        />
        <span
          className="omoide-hide-md"
          style={{
            fontFamily: "var(--font-sans)",
            fontWeight: 600,
            fontSize: 10.5,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            color: "var(--cobalt)",
            whiteSpace: "nowrap",
          }}
        >
          {lang === "ja" ? "みんなの絵本棚" : "Picture-book archive"}
        </span>
      </a>
      <div className="omoide-lp-language">
        <LangSwitch lang={lang} setLang={setLang} />
      </div>
      <nav
        className="omoide-lp-nav"
        aria-label={lang === "ja" ? "メインナビゲーション" : "Main navigation"}
        style={{ display: "flex", gap: 22, alignItems: "center", color: "var(--ink-2)" }}
      >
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
        <a
          className="btn btn-accent"
          href={SHELF_NEW_HREF}
          style={{ minHeight: 38, padding: "8px 16px", fontSize: 12, textDecoration: "none" }}
        >
          {copy.nav.start}
        </a>
      </nav>
    </header>
  );
}
