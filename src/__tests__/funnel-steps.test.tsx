import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

import FunnelSteps from "@/components/FunnelSteps";
import {
  resetServerTestLocale,
  setServerTestLocale,
} from "@/test-utils/intlServer";

describe("FunnelSteps", () => {
  afterEach(() => {
    resetServerTestLocale();
  });

  it("renders the four steps with the current one marked", async () => {
    const markup = renderToStaticMarkup(await FunnelSteps({ current: 2 }));

    expect(markup).toContain("思い出を話す");
    expect(markup).toContain("絵柄を選ぶ");
    expect(markup).toContain("プランを選ぶ");
    expect(markup).toContain("できあがり");
    expect(markup).toContain('aria-label="ステップ 2 / 4"');
    expect(markup).toContain("funnel-steps__item--current");
  });

  it("renders English step labels for the en locale", async () => {
    setServerTestLocale("en");

    const markup = renderToStaticMarkup(await FunnelSteps({ current: 1 }));

    expect(markup).toContain("Share your memories");
    expect(markup).toContain("Pick an art style");
    expect(markup).toContain('aria-label="Step 1 of 4"');
  });
});
