// UX-R05: Japanese headings broke inside a word ("卒業してからの歩/みを…"),
// and the shelf CTA under a long shelf name read "…本棚でみ/んなの本を見る".
// Chromium's `word-break: auto-phrase` wraps Japanese at phrase boundaries and
// still breaks inside a phrase that cannot fit, so it adds no overflow.
// Browsers without it drop the declaration and keep today's wrapping.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

function rulesWith(declaration: RegExp): { selector: string; body: string }[] {
  const rules: { selector: string; body: string }[] = [];
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  for (let match = rule.exec(css); match; match = rule.exec(css)) {
    if (declaration.test(match[2])) {
      rules.push({ selector: match[1].replace(/\/\*[\s\S]*?\*\//g, "").trim(), body: match[2] });
    }
  }
  return rules;
}

describe("Japanese phrase wrapping", () => {
  const rules = rulesWith(/word-break:\s*auto-phrase/);
  const selectors = rules.map((rule) => rule.selector);

  it("keeps Japanese headings from breaking inside a word", () => {
    const heading = selectors.find((selector) => selector.includes(":lang(ja)") && /\bh1\b/.test(selector));
    expect(heading, "a :lang(ja) rule for headings").toBeTruthy();
    expect(heading).toMatch(/\bh2\b/);
    expect(heading).toMatch(/\bh3\b/);
  });

  it("keeps the shelf return link from breaking inside a word", () => {
    expect(selectors.some((selector) => selector.includes(":lang(ja)") && selector.includes(".shelf-return__link"))).toBe(true);
  });

  // Review (2026-10-29, CONFIRMED in Chromium): phrase wrapping ends lines
  // earlier, so a title clamped to two lines (CoverFace, ShelfBookGrid) went to
  // three and lost its end. In a box sized to its content (the library's shelf
  // pills) one long phrase widened the box to 449px on a 360px screen.
  it("leaves clamped titles alone and still breaks a phrase that cannot fit", () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const { selector, body } of rules) {
      expect(selector).toContain(':not([class*="line-clamp"])');
      expect(body).toMatch(/overflow-wrap:\s*anywhere/);
    }
  });

  it("leaves English pages alone", () => {
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) expect(selector).toContain(":lang(ja)");
  });
});
