import { describe, expect, it } from "vitest";
import { apiErrorText, type ApiErrorKey } from "@/lib/apiErrors";
import jaErrors from "@/messages/ja/errors.json";

/** Flattens the catalog into dot-joined leaf keys ("interview.notFound", ...). */
function collectKeys(value: unknown, prefix = ""): string[] {
  if (typeof value === "string") return [prefix];
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Unexpected catalog node at "${prefix}"`);
  }
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => collectKeys(child, prefix ? `${prefix}.${key}` : key)
  );
}

/** Superset of every ICU argument used in the errors catalog. */
const ALL_ICU_VALUES = { min: 3, max: 30, current: 1 } as const;

describe("apiErrorText", () => {
  it("resolves ja messages byte-identically to the shipped catalog", () => {
    expect(apiErrorText("ja", "interview.notFound")).toBe(
      "インタビューが見つかりません"
    );
    expect(apiErrorText("ja", "common.internalError")).toBe(
      "処理を完了できませんでした。時間をおいて再度お試しください。解決しない場合はサポートへお問い合わせください。"
    );
    expect(apiErrorText("ja", "shelfPack.seatAlreadyUsed")).toBe(
      "この本棚では、すでに1冊分のまとめ払い枠をご利用済みです。追加で作る場合はプランをご購入ください。"
    );
    expect(apiErrorText("ja", "share.reportReceived")).toBe(
      "ご報告ありがとうございます。運営が内容を確認します。"
    );
  });

  it("resolves en messages", () => {
    expect(apiErrorText("en", "interview.notFound")).toBe(
      "Interview not found."
    );
    expect(apiErrorText("en", "shelf.notFound")).toBe("Shelf not found.");
    expect(apiErrorText("en", "common.tooManyRequests")).toBe(
      "Too many requests. Please wait a moment and try again."
    );
  });

  it("interpolates ICU variables in both locales", () => {
    expect(
      apiErrorText("ja", "checkout.customPageCountRange", { min: 13, max: 30 })
    ).toBe("カスタムプランのページ数は13〜30ページの整数で指定してください");
    expect(
      apiErrorText("ja", "interview.minTurnsRequired", { min: 3, current: 1 })
    ).toBe("最低3問は回答してください（現在1問）");
    expect(apiErrorText("ja", "interview.answerTooLong", { max: 500 })).toBe(
      "回答は500文字以内でお願いします"
    );
    expect(apiErrorText("ja", "shelf.nameTooLong", { max: 40 })).toBe(
      "本棚名は40文字以内で入力してください"
    );
    expect(
      apiErrorText("en", "interview.minTurnsRequired", { min: 3, current: 1 })
    ).toBe("Please answer at least 3 questions (currently 1).");
    expect(
      apiErrorText("en", "checkout.customPageCountRange", { min: 13, max: 30 })
    ).toBe(
      "For the custom plan, please specify a whole number of pages between 13 and 30."
    );
  });

  it("resolves every catalog key in every locale without leaking raw keys or ICU braces", () => {
    const keys = collectKeys(jaErrors) as ApiErrorKey[];
    expect(keys.length).toBeGreaterThan(0);

    for (const locale of ["ja", "en"] as const) {
      for (const key of keys) {
        const text = apiErrorText(locale, key, ALL_ICU_VALUES);
        expect(text, `${locale}:${key}`).not.toBe("");
        // An unresolved message renders the raw key path.
        expect(text, `${locale}:${key}`).not.toContain("errors.");
        // A missing ICU argument (or unsubstituted braces) would leak "{".
        expect(text, `${locale}:${key}`).not.toContain("{");
      }
    }
  });
});
