import { describe, expect, it } from "vitest";
import { containsJapaneseScript, textMatchesLocale } from "@/lib/textLocale";

describe("textMatchesLocale", () => {
  it("treats kana and kanji text as Japanese", () => {
    expect(containsJapaneseScript("おじいちゃんと川へ行った")).toBe(true);
    expect(containsJapaneseScript("カメラ")).toBe(true);
    expect(containsJapaneseScript("祖父")).toBe(true);
    expect(textMatchesLocale("おじいちゃんと川へ行った", "ja")).toBe(true);
    expect(textMatchesLocale("おじいちゃんと川へ行った", "en")).toBe(false);
  });

  it("treats Latin-only text as English", () => {
    expect(textMatchesLocale("Grandpa and I went fishing.", "en")).toBe(true);
    expect(textMatchesLocale("Grandpa and I went fishing.", "ja")).toBe(false);
  });
});
