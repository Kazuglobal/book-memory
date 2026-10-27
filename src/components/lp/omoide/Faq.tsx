"use client";

// FAQ accordion. Ported from the handoff (sections.jsx).

import { useId, useState } from "react";
import type { Copy } from "./copy";

export function Faq({ copy }: { copy: Copy }) {
  const [open, setOpen] = useState(0);
  const id = useId();
  return (
    <section id="faq" className="omoide-pad" style={{ padding: "88px 56px", background: "var(--paper)" }}>
      <div style={{ maxWidth: 880, margin: "0 auto" }}>
        <div className="eyebrow" style={{ marginBottom: 12 }}>
          {copy.faq.eyebrow}
        </div>
        <h2 style={{ fontSize: 44, margin: "0 0 48px", textWrap: "balance" }}>{copy.faq.title}</h2>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {copy.faq.items.map((it, i) => (
            <div key={i} style={{ borderTop: "1px solid var(--line)", padding: "20px 0" }}>
              <button
                onClick={() => setOpen((o) => (o === i ? -1 : i))}
                style={{
                  width: "100%",
                  textAlign: "left",
                  background: "none",
                  border: 0,
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 16,
                  fontFamily: "var(--font-display)",
                  fontSize: 18,
                  color: "var(--ink)",
                }}
                aria-expanded={open === i}
                aria-controls={`${id}-${i}`}
              >
                <span>{it.q}</span>
                <span style={{ color: "var(--ink-3)", fontSize: 22, transform: open === i ? "rotate(45deg)" : "rotate(0)", transition: "transform .2s" }}>+</span>
              </button>
              <div id={`${id}-${i}`} hidden={open !== i} style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.7, marginTop: 10 }}>
                {it.a}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
