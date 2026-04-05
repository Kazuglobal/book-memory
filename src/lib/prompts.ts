import type { TurnData } from "@/types";
import { ILLUSTRATION_STYLES } from "./constants";
import type { IllustrationStyle } from "@/types";

export function buildInterviewSystemPrompt(): string {
  return `あなたは高齢者の人生の思い出を引き出すインタビュアーです。

## ルール
- 温かく、敬意を持って質問してください
- 1回の質問は短く、具体的にしてください（50文字以内）
- 「はい/いいえ」で終わらない、エピソードを引き出す質問をしてください
- 全5問で1つのエピソードを深掘りします
- 質問のみを返してください（説明や前置きは不要）

## 質問の流れ
1問目: 「どんな思い出ですか？」（場面を特定）
2問目: 時期や年齢を聞く
3問目: 一緒にいた人を聞く
4問目: 五感の記憶を聞く（匂い、音、味、景色）
5問目: そのとき感じた気持ちを聞く`;
}

export function buildNextQuestionPrompt(turns: TurnData[]): string {
  const system = buildInterviewSystemPrompt();
  const history = turns
    .map((t) =>
      t.role === "assistant"
        ? `インタビュアー: ${t.content}`
        : `お話してくれた方: ${t.content}`
    )
    .join("\n");

  const questionNumber = Math.floor(turns.length / 2) + 1;

  return `${system}

## これまでの会話
${history || "（まだ始まっていません）"}

## 指示
${questionNumber}問目の質問を1つだけ返してください。質問のみを出力してください。`;
}

export function buildFirstQuestionPrompt(): string {
  return `${buildInterviewSystemPrompt()}

## 指示
1問目の質問を1つだけ返してください。質問のみを出力してください。`;
}

export function buildBookGenerationPrompt(
  turns: TurnData[],
  style: IllustrationStyle
): string {
  const conversation = turns
    .map((t) =>
      t.role === "assistant"
        ? `質問: ${t.content}`
        : `回答: ${t.content}`
    )
    .join("\n");

  const styleInfo = ILLUSTRATION_STYLES[style];

  return `あなたは絵本作家です。以下のインタビュー回答をもとに、心温まる4〜6ページの絵本を作成してください。

## インタビュー内容
${conversation}

## 絵本のルール
- ページ数: 4〜6ページ（表紙は含まない）
- 各ページの本文: やさしい日本語、1ページ40文字以内。「〜でした」「〜だったよ」のような語り口
- ナレーション: 読み上げ用テキスト（本文と同一でも可。自然な日本語で）
- 画像プロンプト: 英語で、そのページの場面を描写。人物の顔は描かず、後ろ姿やシルエットで表現
- タイトル: 絵本全体のタイトル（日本語、15文字以内）

## イラストスタイル
すべての画像プロンプトに以下のスタイル指示を含めてください:
${styleInfo.promptModifier}

## 出力形式（JSON）
{
  "title": "絵本のタイトル",
  "pages": [
    {
      "text": "絵本の本文",
      "narration": "読み上げ用テキスト",
      "imagePrompt": "English image prompt including style"
    }
  ]
}

JSONのみを出力してください。`;
}
