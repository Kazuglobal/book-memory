// @vitest-environment happy-dom
// LP 3D shelf queue 2026-09-28, #5: the hero keeps the CSS bookshelf in the
// server-rendered HTML (fast first paint, no WebGL needed) and only swaps to the
// 3D shelf on capable clients.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LandingC } from "@/components/lp/omoide/LandingC";
import { heroBooks } from "@/components/lp/omoide/sampleShelf";

describe("LP hero shelf", () => {
  it("server-renders the CSS bookshelf inside the 3D-capable wrapper", () => {
    const markup = renderToStaticMarkup(<LandingC initialLang="ja" autoFlip={false} />);

    const hero = markup.slice(markup.indexOf("omoide-hero-shelf3d"));
    expect(hero.indexOf('data-shelf3d-state="css"')).toBeGreaterThan(-1);
    expect(hero.indexOf("omoide-bookshelf-wrap")).toBeGreaterThan(-1);
    // No three.js canvas in the HTML.
    expect(markup).not.toContain("<canvas");
  });

  it("puts eight sample books on the hero shelf in both languages", () => {
    expect(heroBooks("ja")).toHaveLength(8);
    expect(heroBooks("en").map((book) => book.cover)).toEqual(
      heroBooks("ja").map((book) => book.cover)
    );
  });
});
