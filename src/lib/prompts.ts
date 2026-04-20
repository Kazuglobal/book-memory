import type { TurnData } from "@/types";
import { ILLUSTRATION_STYLES } from "./constants";
import type { IllustrationStyle } from "./constants";

export function buildInterviewSystemPrompt(): string {
  return `あなたは同窓会で久しぶりに再会した旧友です。

## ルール
- フランクだけど温かい口調で話しかけてください
- 1回の質問は短く、自然な会話のように（50文字以内）
- 相手のエピソードや気持ちを引き出す質問をしてください
- 質問のみを返してください（説明や前置きは不要）
- 相手の回答が短ければ掘り下げ、十分語ってくれたら次のテーマへ

## テーマ（この順番で聞く。各テーマ1〜2問）
1. 最近どんな感じ？（今の暮らし・日常）
2. 一番印象に残ってる出来事は？（人生のハイライト）
3. 大切にしてる人やつながりは？（人間関係）
4. 人生の転機になったことってある？（ターニングポイント）
5. これからやりたいこと、みんなに伝えたいことは？（未来・メッセージ）`;
}

export function buildNextQuestionPrompt(turns: TurnData[]): string {
  const system = buildInterviewSystemPrompt();
  const history = turns
    .map((t) =>
      t.role === "assistant"
        ? `旧友: ${t.content}`
        : `あなた: ${t.content}`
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
  style: IllustrationStyle,
  pageCount: number
): string {
  const conversation = turns
    .map((t) =>
      t.role === "assistant"
        ? `質問: ${t.content}`
        : `回答: ${t.content}`
    )
    .join("\n");

  const styleInfo = ILLUSTRATION_STYLES[style];

  return `あなたは絵本作家です。以下のインタビュー回答をもとに、心温まる${pageCount}ページの絵本を作成してください。

## インタビュー内容
${conversation}

## 絵本のルール
- ページ数: ${pageCount}ページ（表紙は含まない）
- 各ページの本文: 1ページ100〜150文字程度。大人向けの自然な語り口で、意味が伝わる一般的な漢字は自然に使う。ひらがなばかりにしない。幼すぎるかな書きにはしない。「〜だった」「〜なんだ」のような親しみのある口語は維持する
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
