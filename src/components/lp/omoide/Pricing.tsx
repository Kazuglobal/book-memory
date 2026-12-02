"use client";

// Interactive pricing / plan picker. Ported from the handoff (sections.jsx).

import { useState } from "react";
import { calculateCustomPriceYen, CUSTOM_PLAN_CONFIG } from "@/lib/constants";
import type { Copy } from "./copy";

export function PlanPicker({ copy, ctaHref }: { copy: Copy; ctaHref: string }) {
  const [selected, setSelected] = useState("standard");
  const [customPages, setCustomPages] = useState<number>(CUSTOM_PLAN_CONFIG.minPages);
  const customPrice = calculateCustomPriceYen(customPages);
  const isCustom = selected === "custom";
  const selectedPlan = isCustom
    ? { id: "custom", name: copy.plans.customLabel, pages: customPages, price: customPrice, tag: copy.plans.customDesc }
    : copy.plans.fixed.find((p) => p.id === selected) ?? copy.plans.fixed[0];

  return (
    <section id="plans" className="omoide-pad" style={{ padding: "88px 56px", background: "var(--paper)" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <div className="eyebrow" style={{ marginBottom: 12 }}>
          {copy.plans.eyebrow}
        </div>
        <h2 style={{ fontSize: 44, margin: "0 0 12px", textWrap: "balance" }}>{copy.plans.title}</h2>
        <p style={{ fontSize: 16, color: "var(--ink-2)", margin: "0 0 28px", maxWidth: 580 }}>{copy.plans.sub}</p>

        <div
          style={{
            marginBottom: 24,
            padding: "20px 24px",
            borderRadius: 18,
            background: "var(--bg)",
            border: "1px solid var(--line)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 4, maxWidth: 720 }}>
            <span
              style={{
                alignSelf: "flex-start",
                padding: "2px 10px",
                borderRadius: 999,
                background: "var(--ink)",
                color: "var(--paper)",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: ".04em",
              }}
            >
              {copy.plans.freeBanner.badge}
            </span>
            <strong style={{ fontSize: 17, color: "var(--ink)" }}>{copy.plans.freeBanner.title}</strong>
            <span style={{ fontSize: 13.5, color: "var(--ink-2)", lineHeight: 1.6 }}>
              {copy.plans.freeBanner.desc}
            </span>
          </div>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 36, lineHeight: 1, color: "var(--ink)" }}>
            {copy.plans.freeBanner.price}
          </div>
        </div>

        <div className="omoide-plans" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 20 }}>
          {copy.plans.fixed.map((p) => {
            const sel = selected === p.id;
            return (
              <button
                key={p.id}
                aria-pressed={sel}
                onClick={() => setSelected(p.id)}
                style={{
                  textAlign: "left",
                  padding: 24,
                  borderRadius: 18,
                  cursor: "pointer",
                  background: sel ? "var(--ink)" : "var(--bg)",
                  color: sel ? "var(--paper)" : "var(--ink)",
                  border: "1px solid " + (sel ? "var(--ink)" : "var(--line)"),
                  transition: "all .2s",
                  position: "relative",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {p.featured && (
                  <div style={{ position: "absolute", top: -10, left: 20, padding: "3px 10px", background: "var(--accent-strong)", color: "#fff", fontSize: 11, fontWeight: 600, borderRadius: 999, letterSpacing: ".05em" }}>
                    {p.tag}
                  </div>
                )}
                <div style={{ fontSize: 14, opacity: 0.7 }}>{p.name}</div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 36, lineHeight: 1, margin: "8px 0" }}>¥{p.price.toLocaleString()}</div>
                <div style={{ fontSize: 13, opacity: 0.7 }}>
                  {p.pages} {copy.plans.pagesLabel}
                </div>
                {!p.featured && <div style={{ fontSize: 11, marginTop: "auto", paddingTop: 16, fontFamily: "var(--font-mono)", opacity: 0.7 }}>{p.tag}</div>}
              </button>
            );
          })}
          <div
            className="omoide-custom-plan"
            data-selected={isCustom}
            style={{
              textAlign: "left",
              padding: 24,
              borderRadius: 18,
              background: isCustom ? "var(--ink)" : "var(--bg)",
              color: isCustom ? "var(--paper)" : "var(--ink)",
              border: "1px dashed " + (isCustom ? "var(--ink)" : "var(--line)"),
              transition: "all .2s",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <button
              type="button"
              aria-pressed={isCustom}
              onClick={() => setSelected("custom")}
              style={{ background: "none", border: 0, color: "inherit", padding: 0, textAlign: "left", cursor: "pointer", width: "100%" }}
            >
              <div style={{ fontSize: 14, opacity: 0.7 }}>{copy.plans.customLabel}</div>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 36, lineHeight: 1, margin: "8px 0" }}>¥{customPrice.toLocaleString()}</div>
              <div style={{ fontSize: 13, opacity: 0.7 }}>
                {customPages} {copy.plans.pagesLabel}
              </div>
              {!isCustom && <div style={{ fontSize: 11, paddingTop: 16, fontFamily: "var(--font-mono)", opacity: 0.7 }}>{copy.plans.customDesc}</div>}
            </button>
            {isCustom && (
              <input
                type="range"
                aria-label={copy.plans.pagesLabel}
                min={CUSTOM_PLAN_CONFIG.minPages}
                max={CUSTOM_PLAN_CONFIG.maxPages}
                value={customPages}
                onChange={(e) => setCustomPages(parseInt(e.target.value))}
                style={{ marginTop: 12, width: "100%", accentColor: "var(--accent)" }}
              />
            )}
          </div>
        </div>

        <div
          className="omoide-grid-summary"
          style={{ marginTop: 32, padding: 28, borderRadius: 18, background: "var(--bg)", border: "1px solid var(--line)", display: "grid", gridTemplateColumns: "1.4fr 1fr auto", gap: 32, alignItems: "center" }}
        >
          <div>
            <div className="eyebrow" style={{ marginBottom: 8 }}>
              {copy.plans.includes}
            </div>
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 16px" }}>
              {copy.plans.bullets.map((b, i) => (
                <li key={i} style={{ fontSize: 13, color: "var(--ink-2)", display: "flex", alignItems: "center", gap: 8 }}>
                  <span aria-hidden="true" style={{ color: "var(--accent-2)" }}>✓</span> {b}
                </li>
              ))}
            </ul>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginBottom: 4, fontFamily: "var(--font-mono)" }}>
              {selectedPlan.name} · {selectedPlan.pages}p
            </div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 44, lineHeight: 1 }}>¥{selectedPlan.price.toLocaleString()}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}>
            <a className="btn btn-accent" href={ctaHref} style={{ padding: "16px 28px", textDecoration: "none" }}>
              {copy.plans.cta} →
            </a>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ink-2)", maxWidth: 320, lineHeight: 1.6 }}>
              {copy.plans.ctaNote}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
