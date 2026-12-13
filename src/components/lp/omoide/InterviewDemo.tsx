"use client";

// AI interview demo — editorial transcript sheet echoing ShelfArchive & BookDetailSheet.

import { useEffect, useRef, useState } from "react";
import type { Copy } from "./copy";
import { EhonAvatar } from "./Book";
import { useReducedMotion } from "./useReducedMotion";
import { ArchiveEyebrow, ArchiveReveal } from "./ArchiveMotion";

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
            background: dark ? "rgba(243,240,234,.85)" : "var(--cobalt)",
            animation: `dot-bounce 1.1s ease-in-out ${i * 0.15}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

type Phase = "q-typing" | "q" | "a-typing" | "a";
type Message = { role: "ai" | "me"; text: string } | { role: "ai-typing" | "me-typing" };

const cobaltVar = "var(--cobalt)";

export function InterviewDemo({ copy }: { copy: Copy }) {
  const turns = copy.demo.turns;
  const total = turns.length;
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<Phase>("q-typing");
  const [paused, setPaused] = useState(false);
  const [onscreen, setOnscreen] = useState(false);
  const demo = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!demo.current || typeof IntersectionObserver === "undefined") {
      setOnscreen(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setOnscreen(entry.isIntersecting));
    observer.observe(demo.current);
    return () => observer.disconnect();
  }, []);
  // "Reduce motion" readers get a still demo they can start themselves (UX-08).
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (reducedMotion) setPaused(true);
  }, [reducedMotion]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const typingMs = (s: string, base = 700) => Math.min(2400, base + Math.min(s.length, 80) * 14);
  const settleMs = 1100;

  useEffect(() => {
    if (paused || !onscreen) return;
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
  }, [step, phase, paused, total, turns, onscreen]);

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
    <section
      id="demo" ref={demo}
      className="omoide-pad"
      style={{
        padding: "88px 56px",
        background: "var(--bg)",
        borderBottom: "1px solid var(--line)",
      }}
    >
      <div
        className="omoide-grid-2"
        style={{
          maxWidth: 1240,
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "0.95fr 1.15fr",
          gap: 72,
          alignItems: "center",
        }}
      >
        <ArchiveReveal>
          <ArchiveEyebrow index="02" label={copy.demo.eyebrow} />
          <h2 style={{ fontSize: 40, margin: "0 0 16px", textWrap: "balance" }}>{copy.demo.title}</h2>
          <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 24px", maxWidth: 440, lineHeight: 1.8 }}>
            {copy.demo.sub}
          </p>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="pill pill-dot">
              {copy.demo.progress.replace("{n}", String(progressN)).replace("{total}", String(total))}
            </span>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="btn btn-ghost"
              style={{ minHeight: 36, padding: "6px 14px", fontSize: 11.5 }}
            >
              {paused ? (isJa ? "▶ 再生" : "▶ Play") : isJa ? "❚❚ 一時停止" : "❚❚ Pause"}
            </button>
            <button
              type="button"
              onClick={restart}
              className="btn btn-ghost"
              style={{ minHeight: 36, padding: "6px 14px", fontSize: 11.5 }}
            >
              ↻ {copy.demo.starter}
            </button>
          </div>

          {/* Cobalt ruler progress mirroring ShelfArchive VolumeRuler */}
          <div style={{ marginTop: 22 }}>
            <div style={{ display: "flex", gap: 6 }}>
              {Array.from({ length: total }).map((_, i) => (
                <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div
                    style={{
                      height: 2,
                      background:
                        i < progressN
                          ? cobaltVar
                          : i === step
                            ? "rgba(31, 63, 176, 0.35)"
                            : "var(--line)",
                      transition: "background-color 0.4s var(--ease)",
                    }}
                  />
                  <span
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 10,
                      color: i < progressN || i === step ? "var(--cobalt)" : "var(--ink-3)",
                      letterSpacing: "0.08em",
                    }}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </ArchiveReveal>

        <ArchiveReveal delayMs={110}>
          <div
            style={{
              background: "var(--paper)",
              borderRadius: 4,
              border: "1px solid var(--line)",
              boxShadow: "var(--shadow-2)",
              padding: 0,
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              height: 500,
            }}
          >
            {/* Editorial topbar echoing ShelfArchive .topbar */}
            <div
              style={{
                padding: "14px 20px",
                borderBottom: "1px solid var(--line)",
                display: "flex",
                alignItems: "center",
                gap: 10,
                color: "var(--cobalt)",
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  background: "var(--cobalt)",

                }}
              />
              <span
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                }}
              >
                {copy.brand}
              </span>
              <span aria-hidden="true" style={{ width: 22, height: 1, background: "var(--cobalt)" }} />
              <span
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: "0.12em",
                  color: "var(--ink-3)",
                }}
              >
                {isJa ? "インタビュー" : "INTERVIEW"}
              </span>
              <div
                style={{
                  marginLeft: "auto",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--cobalt)",
                  fontFamily: "var(--font-mono)",
                  letterSpacing: "0.1em",
                }}
              >
                {String(progressN).padStart(2, "0")} / {String(total).padStart(2, "0")}
              </div>
            </div>

            <div
              ref={scrollRef}
              tabIndex={0}
              role="region"
              aria-label={copy.locale === "ja" ? "AIインタビューのやりとり" : "AI interview transcript"}
              style={{
                flex: 1,
                overflowY: "auto",
                padding: "22px 20px",
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              {messages.map((m, i) => {
                const isAi = m.role === "ai" || m.role === "ai-typing";
                const isTyping = m.role === "ai-typing" || m.role === "me-typing";
                if (isAi) {
                  return (
                    <div
                      key={i}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 10,
                        animation: "msgIn 0.45s cubic-bezier(.2,.8,.2,1)",
                      }}
                    >
                      <EhonAvatar size={28} accent={cobaltVar} />
                      {isTyping ? <TypingDots /> : <div className="bubble ai">{"text" in m ? m.text : ""}</div>}
                    </div>
                  );
                }
                return (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      animation: "msgInR 0.45s cubic-bezier(.2,.8,.2,1)",
                    }}
                  >
                    {isTyping ? <TypingDots dark /> : <div className="bubble me">{"text" in m ? m.text : ""}</div>}
                  </div>
                );
              })}
            </div>

            <div
              style={{
                padding: "12px 16px",
                borderTop: "1px solid var(--line)",
                background: "var(--bg)",
                display: "flex",
                gap: 8,
                alignItems: "center",
              }}
            >
              <div
                style={{
                  flex: 1,
                  padding: "10px 14px",
                  borderRadius: 2,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  fontSize: 13,
                  color: "var(--ink-3)",
                }}
              >
                {phase === "a-typing" ? (isJa ? "入力中…" : "Typing…") : copy.demo.placeholder}
              </div>
              {/* Decoration of the demo's input bar, not a working control. */}
              <span
                className="btn btn-primary"
                aria-hidden="true"
                style={{
                  minHeight: 38,
                  padding: "8px 16px",
                  fontSize: 12,
                  background: "var(--ink-3)",
                  borderColor: "var(--ink-3)",
                }}
              >
                {copy.demo.send}
              </span>
            </div>
          </div>
        </ArchiveReveal>
      </div>
    </section>
  );
}
