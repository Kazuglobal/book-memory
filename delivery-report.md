# おもいでえほん — Delivery Report

## プロジェクト概要

シニア世代が自身の人生エピソードをAIインタビュー（Q&A形式）で引き出し、Gemini APIで絵本（テキスト+イラスト+音声ナレーション）に変換するフルスタックWebアプリ。

## 技術スタック

| レイヤー | 技術 |
|----------|------|
| フレームワーク | Next.js 14 (App Router) + TypeScript |
| スタイル | Tailwind CSS（カスタム和テーマ） |
| DB | Prisma v5 + SQLite |
| テキスト生成 | `gemini-3.1-flash-lite-preview` (@google/genai) |
| 画像生成 | `gemini-3.1-flash-image-preview` (@google/genai) |
| 音声 | Web Speech API + フォールバックUI |
| 画像保存 | `public/books/{bookId}/page-{index}.png` |

## 実装フェーズ完了状況

| フェーズ | 内容 | 状態 |
|----------|------|------|
| Phase 1 | 基盤セットアップ（Prisma, Tailwind, 型定義） | 完了 |
| Phase 2 | インタビュー機能（Q&A 5問） | 完了 |
| Phase 3 | 絵本テキスト生成 + スタイル選択 | 完了 |
| Phase 4 | 画像生成（リトライ+バッチ） | 完了 |
| Phase 5 | 絵本ビューア（ページめくり+音声） | 完了 |
| Phase 6 | ライブラリ + 共有 | 完了 |
| Phase 7 | 仕上げ（エラーハンドリング, 日本語化） | 完了 |

## データモデル

- **Interview** → **InterviewTurn** (1:N): Q&Aターン
- **Interview** → **Book** (1:1): 絵本
- **Book** → **Page** (1:N): ページ（テキスト+画像+ナレーション）
- **Book** → **ShareLink** (1:N): 共有URL（30日有効期限+公開/非公開）

## API エンドポイント (11本)

| メソッド | パス | 用途 |
|---------|------|------|
| POST | `/api/interviews` | インタビュー開始 |
| GET | `/api/interviews/[id]` | インタビュー取得 |
| POST | `/api/interviews/[id]/turns` | 回答送信→次の質問 |
| GET | `/api/interviews/[id]/turns` | ターン一覧取得 |
| POST | `/api/books` | 絵本生成開始 |
| GET | `/api/books` | ライブラリ一覧 |
| GET | `/api/books/[id]` | 絵本データ取得 |
| DELETE | `/api/books/[id]` | 絵本削除 |
| GET | `/api/books/[id]/status` | 生成進捗 |
| POST/PATCH | `/api/books/[id]/share` | 共有URL生成/切替 |
| GET | `/api/share/[uuid]` | 共有データ取得 |

## 画面フロー

```
トップ(/) → インタビュー(/interview/[id]) → スタイル選択(/style-select/[id])
  → 生成中(/generate/[bookId]) → ビューア(/book/[bookId]) → ライブラリ(/library)
共有: /share/[uuid] (認証不要)
```

## セキュリティ対策

- 全APIルートにCUID形式バリデーション（`isValidId()`）によるパストラバーサル防止
- イラストスタイルのホワイトリスト検証
- 入力文字数制限（MAX_CONTENT_LENGTH = 500）
- 共有URLの有効期限チェック + 公開/非公開制御
- Prismaパラメタライズドクエリによるインジェクション防止
- `.env`ファイルの`.gitignore`除外

## QA結果

### GAN Harness Evaluator — Round 2

| 基準 | スコア | 閾値 | 結果 |
|------|--------|------|------|
| 機能完成度 | 8/10 | 7 | PASS |
| セキュリティ | 8/10 | 7 | PASS |
| 入力バリデーション | 9/10 | 7 | PASS |
| エラーハンドリング | 8/10 | 7 | PASS |
| UI/UX（シニア配慮） | 7/10 | 6 | PASS |
| コード品質 | 8/10 | 7 | PASS |
| ビルド成功 | 10/10 | 10 | PASS |
| 日本語対応 | 9/10 | 7 | PASS |
| データ一貫性 | 8/10 | 7 | PASS |
| API設計 | 8/10 | 7 | PASS |
| 画面フロー | 8/10 | 7 | PASS |

**VERDICT: PASS** (全11基準クリア)

### Round 1→2 修正内容

| 修正 | 内容 |
|------|------|
| C1 | `.gitignore`に`.env`/`/public/books/`/`/prisma/dev.db`追加 |
| C2 | `generateTextWithJson()`にJSON.parseのtry-catch追加 |
| C3 | 全books APIルート（5ファイル）に`isValidId()`追加 |
| H2 | 画像生成ステータスバグ修正（`"partial"`/`"failed"`を正しく設定） |
| H3 | ターンAPIに文字数制限チェック追加 |
| H4 | `books/route.ts`に`isValidIllustrationStyle()`検証追加 |
| M2 | BookViewer `goPrev`バウンダリバグ修正 |
| 追加 | `GenerationProgress`に`"partial"`/`"failed"`ステータス対応 |
| 追加 | 全APIエラーメッセージを日本語に統一 |

## 使用開始手順

```bash
# 1. 依存インストール
npm install

# 2. 環境変数設定
cp .env.local.example .env.local
# GEMINI_API_KEY を設定

# 3. DB初期化
npx prisma db push

# 4. 開発サーバー起動
npm run dev
```

## 既知の制限事項

- 共有ダイアログに公開/非公開トグルUIが未実装（APIは存在）
- Web Speech APIはブラウザ対応依存（非対応ブラウザ向けフォールバックUI有り）
- Gemini API キーが必要（`.env.local`に設定）
- SQLite使用のためシングルユーザー想定
