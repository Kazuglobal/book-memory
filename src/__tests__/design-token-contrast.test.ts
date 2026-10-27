import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// WCAG 2.x 1.4.3: body text needs 4.5:1 against what is behind it. The UX
// sweep (e2e/ux-sweep.spec.ts) checks rendered pages with axe; this pins the
// palette itself so a token change cannot quietly drop every screen below it.

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

function hexToken(css: string, name: string): string {
  const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  if (!match) throw new Error(`${name} is not defined as a 6-digit hex colour`);
  return match[1].toLowerCase();
}

function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`${selector} rule not found`);
  return css.slice(start, css.indexOf("}", start));
}

const app = read("src/app/globals.css");
const lp = read("src/components/lp/omoide/omoide.css");
const tailwind = read("tailwind.config.mts");

describe("design token contrast (WCAG 1.4.3)", () => {
  it("app tertiary text (ink-3) is readable on every app surface", () => {
    const ink3 = hexToken(app, "--app-ink-3");
    for (const surface of ["--app-bg", "--app-paper", "--app-paper-2", "--app-accent-soft"]) {
      expect(contrast(ink3, hexToken(app, surface)), `ink-3 on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("Tailwind's ink-3 and strong coral are the same colours as the CSS tokens", () => {
    expect(tailwind).toContain(`3: "${hexToken(app, "--app-ink-3")}"`);
    expect(tailwind).toContain(`strong: "${hexToken(app, "--app-accent-strong")}"`);
  });

  it("white and paper text on the strong coral are readable", () => {
    const strong = hexToken(app, "--app-accent-strong");
    expect(contrast("#ffffff", strong)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hexToken(app, "--app-paper"), strong)).toBeGreaterThanOrEqual(4.5);
  });

  it("LP tertiary text and coral buttons meet the same thresholds", () => {
    const ink3 = hexToken(lp, "--ink-3");
    for (const surface of ["--bg", "--paper", "--paper-2"]) {
      expect(contrast(ink3, hexToken(lp, surface)), `LP ink-3 on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast("#ffffff", hexToken(lp, "--accent-strong"))).toBeGreaterThanOrEqual(4.5);
  });

  it("coral-filled controls that carry text use the strong coral", () => {
    for (const selector of [".btn-accent", ".shelf-return__link", ".plan-card__badge"]) {
      expect(ruleBody(app, selector), selector).toContain("background: var(--app-accent-strong)");
    }
    expect(ruleBody(lp, ".omoide .btn-accent")).toContain("background: var(--accent-strong)");
  });

  it("no rule hard-codes the old tertiary colour that failed 4.5:1", () => {
    for (const [file, source] of [["globals.css", app], ["omoide.css", lp], ["tailwind", tailwind]]) {
      expect(source.match(/#847a6e/gi) ?? [], file).toEqual([]);
    }
  });
});
