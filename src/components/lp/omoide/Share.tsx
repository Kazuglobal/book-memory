"use client";

// Share & comments section styled as an archival reading desk + comment ledger.

import { useEffect, useState } from "react";
import type { Copy, ShareComment } from "./copy";
import { Book } from "./Book";
import { ArchiveEyebrow, ArchiveReveal } from "./ArchiveMotion";

function CommentIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M2.5 3.5h11v8h-6l-3 2.5v-2.5h-2v-8Z" strokeLinejoin="round" />
    </svg>
  );
}

export function ShareSection({ copy }: { copy: Copy }) {
  const ja = copy.locale === "ja";
  const [likes, setLikes] = useState(0);
  const [liked, setLiked] = useState(false);
  const [comments, setComments] = useState<ShareComment[]>(copy.share.comments);

  useEffect(() => {
    setComments(copy.share.comments);
  }, [copy.locale, copy.share.comments]);
  const [input, setInput] = useState("");

  const submit = () => {
    if (!input.trim()) return;
    setComments((c) => [
      { who: ja ? "あなた" : "You", when: ja ? "たった今" : "just now", txt: input.trim() },
      ...c,
    ]);
    setInput("");
  };

  return (
    <section
      id="share"
      className="omoide-pad"
      style={{
        padding: "88px 56px",
        background: "var(--bg)",
        borderBottom: "1px solid var(--line)",
      }}
    >
      <div style={{ maxWidth: 1240, margin: "0 auto" }}>
        <ArchiveReveal>
          <ArchiveEyebrow index="03" label={copy.share.eyebrow} />
          <h2 style={{ fontSize: 40, margin: "0 0 12px", textWrap: "balance", maxWidth: 700 }}>
            {copy.share.title}
          </h2>
          <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 8px", maxWidth: 560, lineHeight: 1.75 }}>
            {copy.share.sub}
          </p>
          <p role="note" style={{ fontSize: 12.5, color: "var(--ink-3)", margin: "0 0 36px", maxWidth: 560 }}>
            {copy.share.sampleNote}
          </p>
        </ArchiveReveal>

        <div
          className="omoide-grid-2"
          style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 48, alignItems: "start" }}
        >
          <ArchiveReveal>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                padding: "36px clamp(12px, 4vw, 52px) 56px",
                background: "var(--paper)",
                borderRadius: 4,
                border: "1px solid var(--line)",
              }}
            >
              <Book width={460} height={300} locale={copy.locale} initialLeaf={1} controls={true} />
            </div>
          </ArchiveReveal>

          <ArchiveReveal delayMs={100} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                aria-pressed={liked}
                onClick={() => {
                  setLiked(!liked);
                  setLikes((l) => l + (liked ? -1 : 1));
                }}
                className="pill"
                style={{
                  cursor: "pointer",
                  minHeight: 38,
                  padding: "7px 14px",
                  fontSize: 12.5,
                  background: liked ? "var(--cobalt)" : "var(--paper)",
                  color: liked ? "var(--paper)" : "var(--cobalt)",
                  borderColor: "var(--cobalt)",
                  transition: "background-color 0.25s var(--ease), color 0.25s var(--ease)",
                }}
              >
                <span aria-hidden="true">{liked ? "♥" : "♡"}</span>
                {likes} {copy.share.reactions.like}
              </button>
              <span className="pill" style={{ minHeight: 38, padding: "7px 14px", fontSize: 12.5 }}>
                <CommentIcon /> {comments.length} {copy.share.reactions.comment}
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
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "11px 14px",
                  borderRadius: 2,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  fontSize: 15,
                  fontFamily: "inherit",
                  color: "var(--ink)",
                }}
              />
              <button
                type="button"
                className="btn btn-accent"
                aria-label={copy.share.send}
                disabled={!input.trim()}
                onClick={submit}
                style={{ padding: "10px 18px", fontSize: 13 }}
              >
                ↑
              </button>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginTop: 6,
                borderTop: "1px solid var(--line)",
              }}
            >
              {comments.map((c, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    gap: 12,
                    padding: "14px 0",
                    borderBottom: "1px solid var(--line)",
                  }}
                >
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 2,
                      border: "1px solid var(--cobalt)",
                      background: i % 2 === 0 ? "var(--cobalt)" : "var(--paper)",
                      color: i % 2 === 0 ? "var(--paper)" : "var(--cobalt)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: "var(--font-display)",
                      fontSize: 13,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {c.who[0]}
                  </div>
                  <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 3 }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: "var(--ink)" }}>{c.who}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--font-mono)" }}>
                        {c.when}
                      </span>
                    </div>
                    <div style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.7 }}>{c.txt}</div>
                  </div>
                </div>
              ))}
            </div>
          </ArchiveReveal>
        </div>
      </div>
    </section>
  );
}
