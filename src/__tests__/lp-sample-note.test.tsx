// @vitest-environment happy-dom
// F-6: the LP "sample" book and its likes/comments are a demo, not real data.
// The CTA and the section must say so in both locales.

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OMOIDE_COPY } from "@/components/lp/omoide/copy";
import { ShareSection } from "@/components/lp/omoide/Share";

describe("LP sample section is labelled as a demo (F-6)", () => {
  it("labels the secondary CTA as a sample preview", () => {
    expect(OMOIDE_COPY.ja.hero.ctaSecondary).toBe("見本イメージを見る");
    expect(OMOIDE_COPY.en.hero.ctaSecondary).toBe("See a sample preview");
  });

  it("renders the demo note in Japanese", () => {
    const markup = renderToStaticMarkup(<ShareSection copy={OMOIDE_COPY.ja} />);
    expect(markup).toContain("見本はイメージです");
    expect(markup).toContain("実際には保存・公開されません");
  });

  it("renders the demo note in English", () => {
    const markup = renderToStaticMarkup(<ShareSection copy={OMOIDE_COPY.en} />);
    expect(markup).toContain("This is a sample for illustration");
    expect(markup).toContain("nothing is saved or published");
  });
});
