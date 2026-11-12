import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// WCAG 2.x 1.4.11: a focus indicator needs 3:1 against what it is drawn on.
// The ring used to be --app-accent-soft (#f4e4da), about 1.15:1 on the page
// background: keyboard users could not see which button they were on (UX-R16).

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

function hexToken(name: string): string {
  const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  if (!match) throw new Error(`${name} is not defined as a 6-digit hex colour`);
  return match[1].toLowerCase();
}

/** Every rule whose selector list mentions :focus-visible, as "selectors { body }". */
function focusVisibleRules(): string[] {
  return [...css.matchAll(/([^{}]*:focus-visible[^{}]*)\{([^{}]*)\}/g)].map(
    ([, selectors, body]) => `${selectors.trim()} { ${body.trim()} }`
  );
}

describe("focus ring", () => {
  it("has 3:1 or more against every surface a ring is drawn on", () => {
    const ring = hexToken("--app-focus-ring");
    const surfaces = {
      "page background": hexToken("--app-bg"),
      paper: hexToken("--app-paper"),
      "paper 2": hexToken("--app-paper-2"),
      white: "#ffffff",
      "selected tab": "#e1eee7",
      "primary button": hexToken("--app-ink"),
    };
    for (const [name, surface] of Object.entries(surfaces)) {
      expect(contrast(ring, surface), `${ring} on ${name} ${surface}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("is not drawn in the pale accent on buttons, links, tabs and disclosure summaries", () => {
    const paleRings = focusVisibleRules().filter(
      (rule) =>
        /(outline|box-shadow):[^;]*var\(--app-accent-soft\)/.test(rule) &&
        // Text fields keep the pale halo: their border turns --app-accent
        // (3:1 or more on white), which is the indicator.
        !/border-color:\s*var\(--app-accent\)/.test(rule)
    );
    expect(paleRings).toEqual([]);
  });

  it("separates the ring from the dark primary button with a gap", () => {
    const rule = focusVisibleRules().find((r) => r.startsWith(".btn-primary:focus-visible"));
    expect(rule).toBeDefined();
    expect(rule).toContain("var(--app-focus-ring)");
    expect(rule).toContain("var(--app-bg)");
  });
});
