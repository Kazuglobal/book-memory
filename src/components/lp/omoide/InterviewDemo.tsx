"use client";

// AI interview demo — auto-playing back-and-forth chat animation.
// Ported from the handoff (components/sections.jsx). Demo speed is fixed to
// "normal" (the prototype's tweak panel is not shipped in production).

import { useEffect, useRef, useState } from "react";
import type { Copy } from "./copy";
import { EhonAvatar } from "./Book";
import { useReducedMotion } from "./useReducedMotion";

function TypingDots({ dark = false }: { dark?: boolean }) {
  return (
    <div className={"bubble " + (dark ? "me" : "ai")} style={{ display: "flex", gap: 4, padding: "14px 18px" }}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: dark ? "rgba(253,250,243,.7)" : "var(--ink-3)",
            animation: `dot-bounce 1.1s ease-in-out ${i * 0.15}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

type Phase = "q-typing" | "q" | "a-typing" | "a";
type Message = { role: "ai" | "me"; text: string } | { role: "ai-typing" | "me-typing" };

const accentVar = "var(--accent)";

export function InterviewDemo({ copy }: { copy: Copy }) {
  const turns = copy.demo.turns;
  const total = turns.length;
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<Phase>("q-typing");
  const [paused, setPaused] = useState(false);
  // "Reduce motion" readers get a still demo they can start themselves (UX-08).
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (reducedMotion) setPaused(true);
  }, [reducedMotion]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const typingMs = (s: string, base = 700) => Math.min(2400, base + Math.min(s.length, 80) * 14);
  const settleMs = 1100;

  useEffect(() => {
    if (paused) return;
    const cur = turns[step];
    let t: ReturnType<typeof setTimeout>;
    if (phase === "q-typing") {
      t = setTimeout(() => setPhase("q"), typingMs(cur.q));
    } else if (phase === "q") {
      if (!cur.a) {
        t = setTimeout(() => {
          setStep(0);
          setPhase("q-typing");
        }, 2800);
      } else {
        t = setTimeout(() => setPhase("a-typing"), settleMs);
      }
    } else if (phase === "a-typing") {
      t = setTimeout(() => setPhase("a"), typingMs(cur.a, 800));
    } else {
      t = setTimeout(() => {
        if (step + 1 >= total) {
          setStep(0);
          setPhase("q-typing");
        } else {
          setStep((s) => s + 1);
          setPhase("q-typing");
        }
      }, settleMs + 200);
    }
    return () => clearTimeout(t);
  }, [step, phase, paused, total, turns]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [step, phase]);

  const restart = () => {
    setStep(0);
    setPhase("q-typing");
    setPaused(false);
  };

  const messages: Message[] = [];
  for (let i = 0; i < step; i++) {
    messages.push({ role: "ai", text: turns[i].q });
    if (turns[i].a) messages.push({ role: "me", text: turns[i].a });
  }
  if (phase === "q-typing") {
    messages.push({ role: "ai-typing" });
  } else {
    messages.push({ role: "ai", text: turns[step].q });
    if (phase === "a-typing") messages.push({ role: "me-typing" });
    if (phase === "a") messages.push({ role: "me", text: turns[step].a });
  }

  const progressN = Math.min(total, step + (phase === "a" ? 1 : 0));
  const isJa = copy.locale === "ja";

  return (
    <section id="demo" className="omoide-pad" style={{ padding: "88px 56px" }}>
      <div className="omoide-grid-2" style={{ maxWidth: 1180, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1.1fr", gap: 80, alignItems: "center" }}>
        <div>
          <div className="eyebrow" style={{ marginBottom: 12 }}>
            {copy.demo.eyebrow}
          </div>
          <h2 style={{ fontSize: 44, margin: "0 0 16px", textWrap: "balance" }}>{copy.demo.title}</h2>
          <p style={{ fontSize: 16, color: "var(--ink-2)", margin: "0 0 24px", maxWidth: 460 }}>{copy.demo.sub}</p>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span className="pill pill-dot">{copy.demo.progress.replace("{n}", String(progressN)).replace("{total}", String(total))}</span>
            <button onClick={() => setPaused((p) => !p)} className="btn btn-ghost" style={{ padding: "6px 14px", fontSize: 12 }}>
              {paused ? (isJa ? "▶ 再生" : "▶ Play") : isJa ? "❚❚ 一時停止" : "❚❚ Pause"}
            </button>
            <button onClick={restart} className="btn btn-ghost" style={{ padding: "6px 14px", fontSize: 12 }}>
              ↻ {copy.demo.starter}
            </button>
          </div>
          <div style={{ display: "flex", gap: 4, marginTop: 18 }}>
            {Array.from({ length: total }).map((_, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: 3,
                  borderRadius: 2,
                  background: i < progressN ? accentVar : i === step ? `color-mix(in oklab, ${accentVar} 35%, var(--line))` : "var(--line)",
                  transition: "background .4s",
                }}
              />
            ))}
          </div>
        </div>

        <div
          style={{
            background: "var(--paper)",
            borderRadius: 20,
            border: "1px solid var(--line)",
            boxShadow: "var(--shadow-2)",
            padding: 0,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            height: 520,
          }}
        >
          <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--line-2)", display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--leaf)", animation: paused ? "none" : "float-y 1.4s ease-in-out infinite" }} />
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--ink-3)", letterSpacing: ".1em" }}>{copy.brand} · {isJa ? "インタビュー" : "interview"}</div>
            <div style={{ marginLeft: "auto", fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--font-mono)" }}>
              {progressN}/{total}
            </div>
          </div>
          <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: "20px 18px", display: "flex", flexDirection: "column", gap: 14 }}>
            {messages.map((m, i) => {
              const isAi = m.role === "ai" || m.role === "ai-typing";
              const isTyping = m.role === "ai-typing" || m.role === "me-typing";
              if (isAi) {
                return (
                  <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10, animation: "msgIn .4s cubic-bezier(.2,.7,.3,1)" }}>
                    <EhonAvatar size={28} accent={accentVar} />
                    {isTyping ? <TypingDots /> : <div className="bubble ai">{"text" in m ? m.text : ""}</div>}
                  </div>
                );
              }
              return (
                <div key={i} style={{ display: "flex", justifyContent: "flex-end", animation: "msgInR .4s cubic-bezier(.2,.7,.3,1)" }}>
                  {isTyping ? <TypingDots dark /> : <div className="bubble me">{"text" in m ? m.text : ""}</div>}
                </div>
              );
            })}
          </div>
          <div style={{ padding: 14, borderTop: "1px solid var(--line-2)", display: "flex", gap: 8, alignItems: "center" }}>
            <div style={{ flex: 1, padding: "10px 14px", borderRadius: 999, border: "1px solid var(--line)", background: "var(--bg)", fontSize: 13, color: "var(--ink-3)", fontStyle: "italic" }}>
              {phase === "a-typing" ? (isJa ? "入力中…" : "Typing…") : copy.demo.placeholder}
            </div>
            {/* Decoration of the demo's input bar, not a working control. Muted
                with a lighter fill rather than opacity, so its text keeps 4.5:1. */}
            <span className="btn btn-primary" aria-hidden="true" style={{ padding: "10px 18px", fontSize: 13, background: "var(--ink-3)" }}>
              {copy.demo.send}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
