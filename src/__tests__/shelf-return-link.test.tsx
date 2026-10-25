import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

import ShelfReturnLink from "@/components/ShelfReturnLink";
import { resetServerTestLocale, setServerTestLocale } from "@/test-utils/intlServer";

const shelf = { shareUuid: "660e8400-e29b-41d4-a716-446655440000", name: "3年B組 同窓会" };

async function render(onShelf: boolean): Promise<string> {
  return renderToStaticMarkup(await ShelfReturnLink({ shelf, onShelf }));
}

describe("ShelfReturnLink (F-4+)", () => {
  afterEach(() => resetServerTestLocale());

  it("links to the public shelf page", async () => {
    const markup = await render(true);
    expect(markup).toContain(`href="/shelf/${shelf.shareUuid}"`);
    expect(markup).toContain("『3年B組 同窓会』の本棚でみんなの本を見る");
    expect(markup).not.toContain("本棚には並んでいません");
  });

  it("explains that the book itself is not on the shelf", async () => {
    const markup = await render(false);
    expect(markup).toContain("この本は本棚には並んでいません");
    // 共有リンクで公開中のこともあるので「あなただけが見られます」とは言わない（10b-2）。
    expect(markup).not.toContain("あなただけ");
    expect(markup).toContain(`href="/shelf/${shelf.shareUuid}"`);
  });

  it("shows a prominent completion card on the owner's book page", async () => {
    const markup = renderToStaticMarkup(
      await ShelfReturnLink({ shelf, onShelf: true, prominent: true })
    );
    expect(markup).toContain("shelf-return--prominent");
    expect(markup).toContain("みんなの本棚に並んでいます");
    expect(markup).toContain(`href="/shelf/${shelf.shareUuid}"`);
  });

  it("keeps the prominent card honest when the book is not on the shelf", async () => {
    const markup = renderToStaticMarkup(
      await ShelfReturnLink({ shelf, onShelf: false, prominent: true })
    );
    expect(markup).toContain("この本は本棚には並んでいません");
    expect(markup).not.toContain("みんなの本棚に並んでいます");
  });

  it("renders English copy", async () => {
    setServerTestLocale("en");
    const markup = await render(false);
    expect(markup).toContain("isn&#x27;t displayed on the shelf");
    expect(markup).toContain("See everyone&#x27;s books");
  });
});
