// @vitest-environment happy-dom
// The LP hero renders the real curved shelf archive (ShelfArchive in embedded
// demo mode) straight in the SSR HTML — no WebGL, no three.js, no duplicate h1.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LandingC } from "@/components/lp/omoide/LandingC";
import { heroBooks } from "@/components/lp/omoide/sampleShelf";

describe("LP hero shelf", () => {
  it("server-renders the curved shelf archive in demo mode without WebGL or extra h1", () => {
    const markup = renderToStaticMarkup(<LandingC initialLang="ja" autoFlip={false} />);

    const hero = markup.slice(markup.indexOf("omoide-hero-shelf"));
    expect(hero).toContain('data-shelf-archive-mode="demo"');
    expect(hero).toContain("見本の本棚");
    expect(hero).toContain("みんなの絵本棚");
    expect(hero).toContain("プログラマーの夜");
    expect(markup.indexOf('data-shelf-archive-mode="demo"')).toBeLessThan(markup.indexOf("<h1"));
    // Pure CSS 3D: no three.js canvas in the HTML.
    expect(markup).not.toContain("<canvas");
    // Only the hero headline is an h1 (embedded demo shelves never add extra h1s).
    expect(markup.match(/<h1\b/g)).toHaveLength(1);
    // Demo shelves never link to fake join or share URLs.
    expect(markup).not.toContain("/join/");
    expect(markup).not.toContain("/share/");
  });

  it("puts eight sample books on the hero shelf in both languages", () => {
    expect(heroBooks("ja")).toHaveLength(8);
    expect(heroBooks("en").map((book) => book.cover)).toEqual(
      heroBooks("ja").map((book) => book.cover)
    );
  });
});
