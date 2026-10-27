"use client";

import type { CSSProperties } from "react";
import ja from "@/messages/ja/errorPage.json";
import en from "@/messages/en/errorPage.json";
import { errorDigest } from "@/lib/errorDigest";

// Root error boundary (UX-03): replaces the root layout when the layout
// itself fails, so there is no next-intl provider, no global CSS and no
// fonts here. Both languages are shown, styles are inline (CSP allows inline
// styles but not inline scripts), and only the digest — never the message —
// is displayed.

const page: CSSProperties = {
  margin: 0,
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "24px 16px",
  background: "#faf7f2",
  color: "#1f1b16",
  fontFamily: "system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif",
};
const card: CSSProperties = { maxWidth: 520, textAlign: "center", lineHeight: 1.7 };
const heading: CSSProperties = { fontSize: 22, margin: "0 0 4px" };
const subheading: CSSProperties = { fontSize: 16, margin: "0 0 16px", color: "#4a4239" };
const body: CSSProperties = { fontSize: 14, color: "#4a4239", margin: "0 0 8px" };
const actions: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 12,
  justifyContent: "center",
  marginTop: 20,
};
const primary: CSSProperties = {
  minHeight: 44,
  padding: "0 22px",
  borderRadius: 999,
  border: 0,
  background: "#1f1b16",
  color: "#ffffff",
  fontSize: 14,
  fontWeight: 700,
  cursor: "pointer",
};
const secondary: CSSProperties = {
  ...primary,
  display: "inline-flex",
  alignItems: "center",
  background: "transparent",
  color: "#1f1b16",
  border: "1px solid #1f1b16",
  textDecoration: "none",
};

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest = errorDigest(error);

  return (
    <html lang="ja">
      <body style={page}>
        <title>{`${ja.title} / ${en.title}`}</title>
        <main style={card}>
          <h1 style={heading}>{ja.title}</h1>
          <p lang="en" style={subheading}>
            {en.title}
          </p>
          <p style={body}>{ja.description}</p>
          <p lang="en" style={body}>
            {en.description}
          </p>
          {digest && (
            <p style={body}>
              {ja.reference.replace("{digest}", digest)}
            </p>
          )}
          <div style={actions}>
            <button type="button" onClick={() => retry()} style={primary}>
              {ja.retry} / <span lang="en">{en.retry}</span>
            </button>
            <a href="/" style={secondary}>
              {ja.home} / <span lang="en">{en.home}</span>
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
