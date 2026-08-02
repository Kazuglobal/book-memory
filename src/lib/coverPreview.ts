import type { TurnData } from "@/types";
import type { IllustrationStyle } from "./constants";
import { generateText } from "./geminiClient";
import { generatePreviewImage } from "./geminiImage";
import { buildCoverPreviewPrompt } from "./prompts";
import { DEFAULT_LOCALE } from "./i18n";
import type { SupportedLocale } from "./i18n";

export interface CoverPreviewResult {
  bytes: Uint8Array;
  contentType: "image/png";
}

// 施策3: 決済前の表紙無料プレビュー。
// テキスト1回（表紙プロンプト生成）+ 画像1回のみで完結する。
export async function generateCoverPreview(
  turns: TurnData[],
  style: IllustrationStyle,
  locale: SupportedLocale = DEFAULT_LOCALE
): Promise<CoverPreviewResult> {
  const imagePrompt = await generateText(
    buildCoverPreviewPrompt(turns, style, locale)
  );
  const result = await generatePreviewImage(imagePrompt);

  if (!result.success || !result.imageBytes) {
    throw new Error(result.error ?? "Preview image generation failed");
  }

  return { bytes: result.imageBytes, contentType: "image/png" };
}
