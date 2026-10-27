"use client";

// Share & comments section with a readable sample book. Ported from the handoff
// (sections.jsx).

import { useEffect, useState } from "react";
import type { Copy, ShareComment } from "./copy";
import { Book } from "./Book";

export function ShareSection({ copy }: { copy: Copy }) {
  const ja = copy.locale === "ja";
  const [likes, setLikes] = useState(47);
  const [liked, setLiked] = useState(false);
  const [comments, setComments] = useState<ShareComment[]>(copy.share.comments);

  useEffect(() => {
    setComments(copy.share.comments);
  }, [copy.locale]);
  const [input, setInput] = useState("");

  const submit = () => {
    if (!input.trim()) return;
    setComments((c) => [{ who: ja ? "あなた" : "You", when: ja ? "たった今" : "just now", txt: input.trim() }, ...c]);
    setInput("");
  };

  return (
    <section id="share" className="omoide-pad" style={{ padding: "88px 56px" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <div className="eyebrow" style={{ marginBottom: 12 }}>
          {copy.share.eyebrow}
        </div>
        <h2 style={{ fontSize: 44, margin: "0 0 12px", textWrap: "balance", maxWidth: 700 }}>{copy.share.title}</h2>
        <p style={{ fontSize: 16, color: "var(--ink-2)", margin: "0 0 8px", maxWidth: 540 }}>{copy.share.sub}</p>
        <p role="note" style={{ fontSize: 13, color: "var(--ink-3)", margin: "0 0 40px", maxWidth: 540 }}>
          {copy.share.sampleNote}
        </p>

        <div className="omoide-grid-2" style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 48, alignItems: "start" }}>
          <div style={{ display: "flex", justifyContent: "center", padding: 40, background: "var(--paper)", borderRadius: 20, border: "1px solid var(--line-2)" }}>
            <Book width={460} height={300} locale={copy.locale} initialLeaf={2} controls={true} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", gap: 12 }}>
              <button
                aria-pressed={liked}
                onClick={() => {
                  setLiked(!liked);
                  setLikes((l) => l + (liked ? -1 : 1));
                }}
                className="pill"
                style={{ cursor: "pointer", padding: "8px 14px", fontSize: 13, background: liked ? "var(--accent-soft)" : "var(--paper-2)", borderColor: liked ? "var(--accent)" : "var(--line-2)" }}
              >
                <span style={{ color: liked ? "var(--accent)" : "var(--ink-3)" }}>{liked ? "♥" : "♡"}</span>
                {likes} {copy.share.reactions.like}
              </button>
              <span className="pill" style={{ padding: "8px 14px", fontSize: 13 }}>
                💬 {comments.length} {copy.share.reactions.comment}
              </span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) submit();
                }}
                aria-label={copy.share.input}
                placeholder={copy.share.input}
                style={{ flex: 1, minWidth: 0, padding: "12px 16px", borderRadius: 999, border: "1px solid var(--line)", background: "var(--paper)", fontSize: 16, fontFamily: "inherit", color: "var(--ink)" }}
              />
              <button className="btn btn-primary" aria-label={copy.share.send} disabled={!input.trim()} onClick={submit} style={{ padding: "10px 18px", fontSize: 13 }}>
                ↑
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 8 }}>
              {comments.map((c, i) => (
                <div key={i} style={{ display: "flex", gap: 12 }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: "50%",
                      background: ["var(--leaf)", "var(--gold)", "var(--accent)", "var(--ink-2)"][i % 4],
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: "var(--font-display)",
                      fontSize: 13,
                      flexShrink: 0,
                    }}
                  >
                    {c.who[0]}
                  </div>
                  <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 2 }}>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{c.who}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--font-mono)" }}>{c.when}</span>
                    </div>
                    <div style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.6 }}>{c.txt}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
