// @vitest-environment happy-dom
// UX sweep after-run (2026-10-27): links that stand on their own line were
// 16–21px tall — under the WCAG 2.2 AA 24px minimum (2.5.8) and this
// project's 44px goal. Links inside a sentence stay inline (2.5.8 exempts them).
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OMOIDE_COPY } from "@/components/lp/omoide/copy";
import { Footer } from "@/components/lp/omoide/Sections";
import PurchaseLegalNotice from "@/components/PurchaseLegalNotice";
import { renderWithIntl } from "@/test-utils/intl";

afterEach(() => {
  cleanup();
});

describe("tap targets for stand-alone links", () => {
  it("gives every LP footer link a 44px target", () => {
    render(<Footer copy={OMOIDE_COPY.ja} />);
    const links = screen.getAllByRole("link").filter((link) => link.closest("nav"));
    expect(links.length).toBe(5);
    for (const link of links) {
      expect(link.style.minHeight, link.textContent ?? "").toBe("44px");
      expect(link.style.display).toBe("inline-flex");
    }
  });

  it("gives the tokusho link under a purchase button a full target, keeping the sentence links inline", () => {
    renderWithIntl(<PurchaseLegalNotice />);
    const tokusho = screen.getByRole("link", { name: "特定商取引法に基づく表記" });
    expect(tokusho.className).toContain("min-h-11");
    expect(tokusho.className).toContain("inline-flex");

    const terms = screen.getByRole("link", { name: "利用規約" });
    expect(terms.className).toBe("underline");
  });
});
