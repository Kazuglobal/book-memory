import type { Page } from "@playwright/test";

// Layout / usability measurements taken inside the page for the UX sweep
// (e2e/ux-sweep.spec.ts). Everything is measured in CSS pixels against the
// current viewport, so the same function works for desktop and mobile
// contexts. The Next.js dev overlay lives in a shadow root and is skipped.

export interface ElementSample {
  sel: string;
  text: string;
  w: number;
  h: number;
  right: number;
}

export interface UxMetrics {
  viewportWidth: number;
  /** scrollWidth - clientWidth of the root: > 1 means a horizontal scrollbar. */
  overflowPx: number;
  overflowOffenders: ElementSample[];
  /** Interactive targets under 24px (WCAG 2.2 AA 2.5.8), inline text links excluded. */
  targetsUnder24: ElementSample[];
  targetsUnder24Count: number;
  /** 24–44px targets: allowed by AA, below this project's 44px goal. */
  targetsUnder44Count: number;
  textUnder12: Array<{ sel: string; text: string; px: number }>;
  lang: string;
  title: string;
  h1Count: number;
}

export async function measureUx(page: Page): Promise<UxMetrics> {
  return page.evaluate(() => {
    const viewportWidth = document.documentElement.clientWidth;

    const selectorOf = (el: Element): string => {
      const testId = el.getAttribute("data-testid");
      if (testId) return `[data-testid="${testId}"]`;
      const id = el.id ? `#${el.id}` : "";
      const classes = Array.from(el.classList).slice(0, 2).map((c) => `.${c}`).join("");
      return `${el.tagName.toLowerCase()}${id}${classes}`;
    };
    const sample = (el: Element, rect: DOMRect) => ({
      sel: selectorOf(el),
      text: ((el as HTMLElement).innerText || el.getAttribute("aria-label") || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 40),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      right: Math.round(rect.right),
    });
    const isHidden = (el: Element) => {
      const style = getComputedStyle(el);
      return (
        style.visibility === "hidden" ||
        style.display === "none" ||
        Number(style.opacity) === 0 ||
        el.closest("[inert], [aria-hidden='true']") !== null
      );
    };
    // `sr-only` content (e.g. the skip link before it is focused) is clipped
    // to a 1px box: it is not a visible target or visible text.
    const isVisuallyHidden = (rect: DOMRect) => rect.width <= 1 && rect.height <= 1;

    const overflowPx = document.documentElement.scrollWidth - viewportWidth;
    const overflowOffenders: ElementSample[] = [];
    if (overflowPx > 1) {
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.right > viewportWidth + 1 && !isHidden(el)) {
          overflowOffenders.push(sample(el, rect));
          if (overflowOffenders.length >= 8) break;
        }
      }
    }

    const interactive = document.querySelectorAll(
      "a[href], button, input:not([type='hidden']), select, textarea, summary, [role='button'], [role='link'], [role='tab'], [role='radio'], [role='checkbox'], [role='switch'], [tabindex]:not([tabindex='-1'])"
    );
    const targetsUnder24: ElementSample[] = [];
    let targetsUnder24Count = 0;
    let targetsUnder44Count = 0;
    for (const el of Array.from(interactive)) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || isVisuallyHidden(rect) || isHidden(el)) continue;
      const style = getComputedStyle(el);
      // 2.5.8 exempts links inside a sentence of running text.
      const parentText = el.parentElement?.textContent ?? "";
      const ownText = el.textContent ?? "";
      const inlineTextLink =
        el.tagName === "A" &&
        style.display === "inline" &&
        parentText.replace(ownText, "").trim().length > 0;
      if (inlineTextLink) continue;
      // A checkbox/radio wrapped by its label: the label is the real target.
      if (el.tagName === "INPUT" && el.closest("label")) {
        const labelRect = el.closest("label")!.getBoundingClientRect();
        if (Math.min(labelRect.width, labelRect.height) >= 24) continue;
      }
      const minSide = Math.min(rect.width, rect.height);
      if (minSide < 24) {
        targetsUnder24Count += 1;
        if (targetsUnder24.length < 12) targetsUnder24.push(sample(el, rect));
      } else if (minSide < 44) {
        targetsUnder44Count += 1;
      }
    }

    const textUnder12: Array<{ sel: string; text: string; px: number }> = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode() && textUnder12.length < 12) {
      const node = walker.currentNode;
      const text = node.textContent?.trim() ?? "";
      const parent = node.parentElement;
      if (!text || !parent || parent.closest("svg, canvas, script, style, noscript")) continue;
      if (isHidden(parent) || parent.getClientRects().length === 0) continue;
      if (isVisuallyHidden(parent.getBoundingClientRect())) continue;
      const px = parseFloat(getComputedStyle(parent).fontSize);
      // font-size: 0 is the icon-only pattern (the name comes from aria-label).
      if (px > 0 && px < 12) textUnder12.push({ sel: selectorOf(parent), text: text.slice(0, 30), px });
    }

    return {
      viewportWidth,
      overflowPx,
      overflowOffenders,
      targetsUnder24,
      targetsUnder24Count,
      targetsUnder44Count,
      textUnder12,
      lang: document.documentElement.lang,
      title: document.title,
      h1Count: document.querySelectorAll("h1").length,
    };
  });
}

/** Waits for fonts and two frames so measurements see the settled layout. */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  });
}
