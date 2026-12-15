// English visitors must not meet untranslated Japanese: the /en landing page and
// the English message catalog may only use Japanese where it is the point (the
// "日本語" language switch).

import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ANONYMOUS_COMMENT_AUTHOR, localizedCommentAuthor } from "@/lib/commentAuthor";

const JAPANESE = /[぀-ヿ㐀-鿿]/;

// Japanese that is allowed on English screens, because it is a way back to Japanese.
const ALLOWED = ["日本語に切り替える", "日本語"];

function withoutAllowed(text: string): string {
  return ALLOWED.reduce((acc, allowed) => acc.split(allowed).join(""), text);
}

function flattenStrings(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenStrings(child, prefix ? `${prefix}.${key}` : key)
  );
}

describe("English screens without Japanese leftovers", () => {
  it("keeps the English message catalog free of Japanese", async () => {
    const messages = (await import("@/messages/en")).default;
    const leftovers = flattenStrings(messages).filter(([, text]) =>
      JAPANESE.test(withoutAllowed(text))
    );
    expect(leftovers).toEqual([]);
  });

  it("renders the English landing page without Japanese text", async () => {
    const { default: EnglishHomePage } = await import("@/app/en/page");
    const markup = renderToStaticMarkup(React.createElement(EnglishHomePage));
    const leftovers = withoutAllowed(markup).match(
      /[^<>"]*[぀-ヿ㐀-鿿][^<>"]*/g
    );
    expect(leftovers).toBeNull();
  });

  it("shows the stored anonymous placeholder as the reader's own word", () => {
    expect(localizedCommentAuthor(ANONYMOUS_COMMENT_AUTHOR, "Anonymous")).toBe("Anonymous");
    expect(localizedCommentAuthor(ANONYMOUS_COMMENT_AUTHOR, "匿名")).toBe("匿名");
    expect(localizedCommentAuthor("Yuki", "Anonymous")).toBe("Yuki");
  });
});
