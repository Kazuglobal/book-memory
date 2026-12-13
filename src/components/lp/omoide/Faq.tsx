"use client";

// Editorial numbered FAQ ledger matching the ShelfArchive visual system.

import { useId, useState } from "react";
import type { Copy } from "./copy";
import { ArchiveEyebrow, ArchiveReveal } from "./ArchiveMotion";

export function Faq({ copy }: { copy: Copy }) {
  const [open, setOpen] = useState(0);
  const id = useId();
  return (
    <section
      id="faq"
      className="omoide-pad"
      style={{
        padding: "88px 56px",
        background: "var(--paper)",
      }}
    >
      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        <ArchiveReveal>
          <ArchiveEyebrow index="06" label={copy.faq.eyebrow} />
          <h2 style={{ fontSize: 40, margin: "0 0 40px", textWrap: "balance" }}>{copy.faq.title}</h2>
        </ArchiveReveal>
        <div style={{ display: "flex", flexDirection: "column", borderBottom: "1px solid var(--line)" }}>
          {copy.faq.items.map((it, i) => {
            const expanded = open === i;
            return (
              <div key={i} style={{ borderTop: "1px solid var(--line)", padding: "20px 0" }}>
                <button
                  type="button"
                  onClick={() => setOpen((o) => (o === i ? -1 : i))}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    background: "none",
                    border: 0,
                    padding: 0,
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 16,
                    fontFamily: "var(--font-display)",
                    fontSize: 18,
                    fontWeight: 700,
                    color: expanded ? "var(--cobalt)" : "var(--ink)",
                    transition: "color 0.25s var(--ease)",
                  }}
                  aria-expanded={expanded}
                  aria-controls={`${id}-${i}`}
                >
                  <span style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
                    <span
                      aria-hidden="true"
                      style={{
                        fontFamily: "var(--font-mono)",
                        fontSize: 11,
                        fontWeight: 600,
                        letterSpacing: "0.14em",
                        color: "var(--cobalt)",
                        flexShrink: 0,
                      }}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span>{it.q}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    style={{
                      color: "var(--cobalt)",
                      fontSize: 22,
                      fontWeight: 400,
                      lineHeight: 1,
                      flexShrink: 0,
                      transform: expanded ? "rotate(45deg)" : "rotate(0)",
                      transition: "transform 0.3s var(--ease)",
                    }}
                  >
                    +
                  </span>
                </button>
                <div
                  id={`${id}-${i}`}
                  hidden={!expanded}
                  style={{
                    fontSize: 14.5,
                    color: "var(--ink-2)",
                    lineHeight: 1.8,
                    marginTop: 12,
                    paddingLeft: 32,
                    maxWidth: "66ch",
                  }}
                >
                  {it.a}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
