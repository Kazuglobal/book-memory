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

const toHex = (channels: number[]) =>
  `#${channels.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("")}`;

// CSS Color 4 OKLCH → sRGB, for the LP tokens written as oklch(L C H).
function oklchToHex(l: number, c: number, h: number): string {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return toHex(linear.map((x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)));
}

/** A colour as the LP writes it: #hex, oklch(...), or var(--token) from omoide.css. */
function lpColour(value: string): string {
  const token = value.match(/^var\((--[\w-]+)\)$/);
  if (token) {
    const declared = lp.match(new RegExp(`${token[1]}:\\s*([^;]+);`));
    if (!declared) throw new Error(`${token[1]} is not declared in omoide.css`);
    return lpColour(declared[1].replace(/\/\*.*$/, "").trim());
  }
  const oklch = value.match(/^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (oklch) return oklchToHex(Number(oklch[1]), Number(oklch[2]), Number(oklch[3]));
  if (/^#[0-9a-f]{3}$/i.test(value)) return `#${[...value.slice(1)].map((c) => c + c).join("")}`;
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  throw new Error(`unsupported colour ${value}`);
}

/** rgba(r,g,b,a) painted over an opaque background. */
function blend(rgba: string, background: string): string {
  const [r, g, b, alpha] = rgba.match(/[\d.]+/g)!.map(Number);
  const under = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  return toHex([r, g, b].map((c, i) => (alpha * c + (1 - alpha) * under[i]) / 255));
}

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

  // Final UX sweep: the LP's illustrative pieces still drew text under 4.5:1.
  it("LP hero spines keep their labels readable", async () => {
    const { HERO_SPINES } = await import("@/components/lp/omoide/Bookshelf");
    for (const spine of HERO_SPINES) {
      const ratio = contrast(lpColour(spine.fg), lpColour(spine.bg));
      expect(ratio, `${spine.ja}: ${spine.fg} on ${spine.bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("LP sample covers keep the title and the small subtitle readable on the page colour", async () => {
    const { COVER_PALETTES } = await import("@/components/lp/omoide/CoverScene");
    const { COVER_META_INK } = await import("@/components/lp/omoide/ShelfScene");
    COVER_PALETTES.forEach((palette, index) => {
      const page = lpColour(palette[2]);
      expect(contrast(lpColour(palette[1]), page), `palette ${index} title`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(blend(COVER_META_INK, page), page), `palette ${index} subtitle`).toBeGreaterThanOrEqual(4.5);
    });
  });

  it("no rule hard-codes the old tertiary colour that failed 4.5:1", () => {
    for (const [file, source] of [["globals.css", app], ["omoide.css", lp], ["tailwind", tailwind]]) {
      expect(source.match(/#847a6e/gi) ?? [], file).toEqual([]);
    }
  });
});
