"use client";

// Editorial pricing specification sheet aligned to ShelfArchive's paper & cobalt system.

import { useState } from "react";
import { calculateCustomPriceYen, CUSTOM_PLAN_CONFIG } from "@/lib/constants";
import { formatApproxUsd } from "@/lib/fxRate";
import { useUsdPerJpy } from "@/hooks/useUsdPerJpy";
import type { Copy } from "./copy";
import { ArchiveEyebrow, ArchiveReveal } from "./ArchiveMotion";

const RATE_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "≈ $6.37" under a yen price on English screens; nothing when no rate. */
function ApproxUsd({ yen, usdPerJpy, muted }: { yen: number; usdPerJpy: number | null; muted: string }) {
  const usd = formatApproxUsd(yen, usdPerJpy);
  if (!usd) return null;
  return (
    <div
      data-testid="approx-usd"
      style={{ fontSize: 12.5, color: muted, fontVariantNumeric: "tabular-nums", marginTop: -2 }}
    >
      ≈ {usd}
    </div>
  );
}

export function PlanPicker({ copy, ctaHref }: { copy: Copy; ctaHref: string }) {
  const rate = useUsdPerJpy(copy.locale === "en" && Boolean(copy.plans.usdNote));
  const usdPerJpy = rate?.usdPerJpy ?? null;
  const usdNote =
    rate && copy.plans.usdNote
      ? copy.plans.usdNote.replace("{date}", RATE_DATE_FORMAT.format(new Date(`${rate.date}T00:00:00Z`)))
      : null;
  const [selected, setSelected] = useState("standard");
  const [customPages, setCustomPages] = useState<number>(CUSTOM_PLAN_CONFIG.minPages);
  const customPrice = calculateCustomPriceYen(customPages);
  const isCustom = selected === "custom";
  const selectedPlan = isCustom
    ? { id: "custom", name: copy.plans.customLabel, pages: customPages, price: customPrice, tag: copy.plans.customDesc }
    : copy.plans.fixed.find((p) => p.id === selected) ?? copy.plans.fixed[0];

  return (
    <section
      id="plans"
      className="omoide-pad"
      style={{
        padding: "88px 56px",
        background: "var(--paper)",
        borderBottom: "1px solid var(--line)",
      }}
    >
      <div style={{ maxWidth: 1240, margin: "0 auto" }}>
        <ArchiveReveal>
          <ArchiveEyebrow index="05" label={copy.plans.eyebrow} />
          <h2 style={{ fontSize: 40, margin: "0 0 12px", textWrap: "balance" }}>{copy.plans.title}</h2>
          <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 28px", maxWidth: 600, lineHeight: 1.75 }}>
            {copy.plans.sub}
          </p>
        </ArchiveReveal>

        <ArchiveReveal delayMs={60}>
          <div
            style={{
              marginBottom: 22,
              padding: "20px 24px",
              borderRadius: 2,
              background: "var(--bg)",
              border: "1px solid var(--cobalt)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 740 }}>
              <span
                style={{
                  alignSelf: "flex-start",
                  padding: "3px 9px",
                  borderRadius: 2,
                  background: "var(--cobalt)",
                  color: "var(--paper)",
                  fontFamily: "var(--font-sans)",
                  fontSize: 10.5,
                  fontWeight: 600,
                  letterSpacing: "0.12em",
                }}
              >
                {copy.plans.freeBanner.badge}
              </span>
              <strong style={{ fontSize: 17, color: "var(--ink)", fontFamily: "var(--font-display)" }}>
                {copy.plans.freeBanner.title}
              </strong>
              <span style={{ fontSize: 13.5, color: "var(--ink-2)", lineHeight: 1.7 }}>
                {copy.plans.freeBanner.desc}
              </span>
            </div>
            <div
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 38,
                fontWeight: 700,
                lineHeight: 1,
                color: "var(--cobalt)",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {copy.plans.freeBanner.price}
            </div>
          </div>
        </ArchiveReveal>

        <ArchiveReveal delayMs={120}>
          <div className="omoide-plans" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}>
            {copy.plans.fixed.map((p) => {
              const sel = selected === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => setSelected(p.id)}
                  style={{
                    textAlign: "left",
                    padding: 24,
                    borderRadius: 2,
                    cursor: "pointer",
                    background: sel ? "var(--cobalt)" : "var(--bg)",
                    color: sel ? "var(--paper)" : "var(--ink)",
                    border: "1px solid " + (sel ? "var(--cobalt)" : "var(--line)"),
                    transition:
                      "background-color 0.28s var(--ease), color 0.28s var(--ease), border-color 0.28s var(--ease), transform 0.25s var(--ease)",
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  {p.featured && (
                    <div
                      style={{
                        position: "absolute",
                        top: -11,
                        left: 18,
                        padding: "3px 9px",
                        background: sel ? "var(--ink)" : "var(--cobalt)",
                        color: "var(--paper)",
                        fontSize: 10.5,
                        fontWeight: 600,
                        borderRadius: 2,
                        letterSpacing: "0.1em",
                      }}
                    >
                      {p.tag}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      letterSpacing: "0.06em",
                      color: sel ? "rgba(243,240,234,0.9)" : "var(--ink-2)",
                    }}
                  >
                    {p.name}
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 36,
                      fontWeight: 700,
                      lineHeight: 1,
                      margin: "8px 0",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    ¥{p.price.toLocaleString()}
                  </div>
                  <ApproxUsd
                    yen={p.price}
                    usdPerJpy={usdPerJpy}
                    muted={sel ? "rgba(243,240,234,0.88)" : "var(--ink-3)"}
                  />
                  <div style={{ fontSize: 13, color: sel ? "rgba(243,240,234,0.9)" : "var(--ink-2)" }}>
                    {p.pages} {copy.plans.pagesLabel}
                  </div>
                  {!p.featured && (
                    <div
                      style={{
                        fontSize: 11,
                        marginTop: "auto",
                        paddingTop: 16,
                        fontFamily: "var(--font-mono)",
                        color: sel ? "rgba(243,240,234,0.88)" : "var(--ink-3)",
                      }}
                    >
                      {p.tag}
                    </div>
                  )}
                </button>
              );
            })}
            <div
              className="omoide-custom-plan"
              data-selected={isCustom}
              style={{
                textAlign: "left",
                padding: 24,
                borderRadius: 2,
                background: isCustom ? "var(--cobalt)" : "var(--bg)",
                color: isCustom ? "var(--paper)" : "var(--ink)",
                border: "1px dashed " + (isCustom ? "var(--cobalt)" : "var(--line)"),
                transition:
                  "background-color 0.28s var(--ease), color 0.28s var(--ease), border-color 0.28s var(--ease)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <button
                type="button"
                aria-pressed={isCustom}
                onClick={() => setSelected("custom")}
                style={{
                  background: "none",
                  border: 0,
                  color: "inherit",
                  padding: 0,
                  textAlign: "left",
                  cursor: "pointer",
                  width: "100%",
                }}
              >
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: isCustom ? "rgba(243,240,234,0.9)" : "var(--ink-2)",
                  }}
                >
                  {copy.plans.customLabel}
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 36,
                    fontWeight: 700,
                    lineHeight: 1,
                    margin: "8px 0",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  ¥{customPrice.toLocaleString()}
                </div>
                <ApproxUsd
                  yen={customPrice}
                  usdPerJpy={usdPerJpy}
                  muted={isCustom ? "rgba(243,240,234,0.88)" : "var(--ink-3)"}
                />
                <div style={{ fontSize: 13, color: isCustom ? "rgba(243,240,234,0.9)" : "var(--ink-2)" }}>
                  {customPages} {copy.plans.pagesLabel}
                </div>
                {!isCustom && (
                  <div
                    style={{
                      fontSize: 11,
                      paddingTop: 16,
                      fontFamily: "var(--font-mono)",
                      color: "var(--ink-3)",
                    }}
                  >
                    {copy.plans.customDesc}
                  </div>
                )}
              </button>
              {isCustom && (
                <input
                  type="range"
                  aria-label={copy.plans.pagesLabel}
                  min={CUSTOM_PLAN_CONFIG.minPages}
                  max={CUSTOM_PLAN_CONFIG.maxPages}
                  value={customPages}
                  onChange={(e) => setCustomPages(parseInt(e.target.value))}
                  style={{ marginTop: 12, width: "100%", accentColor: "#f3f0ea" }}
                />
              )}
            </div>
          </div>

          <div
            className="omoide-grid-summary"
            style={{
              marginTop: 24,
              padding: "26px 28px",
              borderRadius: 2,
              background: "var(--bg)",
              border: "1px solid var(--line)",
              display: "grid",
              gridTemplateColumns: "1.4fr 1fr auto",
              gap: 32,
              alignItems: "center",
            }}
          >
            <div>
              <div className="eyebrow" style={{ marginBottom: 10 }}>
                {copy.plans.includes}
              </div>
              <ul
                style={{
                  margin: 0,
                  padding: 0,
                  listStyle: "none",
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "8px 18px",
                }}
              >
                {copy.plans.bullets.map((b, i) => (
                  <li
                    key={i}
                    style={{ fontSize: 13, color: "var(--ink-2)", display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <span aria-hidden="true" style={{ color: "var(--cobalt)", fontWeight: 700 }}>
                      ✓
                    </span>{" "}
                    {b}
                  </li>
                ))}
              </ul>
            </div>
            <div style={{ textAlign: "right" }}>
              <div
                style={{
                  fontSize: 11.5,
                  color: "var(--cobalt)",
                  marginBottom: 4,
                  fontFamily: "var(--font-mono)",
                  letterSpacing: "0.08em",
                  fontWeight: 600,
                }}
              >
                {selectedPlan.name} · {selectedPlan.pages}p
              </div>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 42,
                  fontWeight: 700,
                  lineHeight: 1,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                ¥{selectedPlan.price.toLocaleString()}
              </div>
              <ApproxUsd yen={selectedPlan.price} usdPerJpy={usdPerJpy} muted="var(--ink-3)" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}>
              <a
                className="btn btn-accent"
                href={ctaHref}
                style={{ padding: "14px 28px", textDecoration: "none" }}
              >
                {copy.plans.cta} →
              </a>
              <p style={{ margin: 0, fontSize: 12, color: "var(--ink-2)", maxWidth: 320, lineHeight: 1.65 }}>
                {copy.plans.ctaNote}
              </p>
            </div>
          </div>
          {usdNote && (
            <p
              data-testid="approx-usd-note"
              style={{ margin: "14px 0 0", fontSize: 12, color: "var(--ink-3)", lineHeight: 1.65 }}
            >
              {usdNote}
            </p>
          )}
        </ArchiveReveal>
      </div>
    </section>
  );
}
