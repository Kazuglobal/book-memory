// @vitest-environment happy-dom
// The cinematic intro has a server-rendered fallback and precedes the working demo.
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
    expect(markup).toContain("みんなの絵本棚");
    expect(hero).toContain("プログラマーの夜");
    expect(markup.indexOf('data-shelf-archive-mode="demo"')).toBeGreaterThan(markup.indexOf("<h1"));
    expect(markup).toContain("/lp/memory/1.webp");
    expect(markup).toContain("卒業から、再会まで。");
    expect(markup).toContain('href="#how"');
    // WebGL is hydrated only on supported devices.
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
