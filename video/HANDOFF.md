# ローカル移行メモ（2026-10-21）

クラウドのセッションから、ローカル PC での制作に移行するための引き継ぎ。
計画の全体は [`PLAN.md`](PLAN.md)、正本仕様は [`docs/spec-v3.0.md`](docs/spec-v3.0.md)。

## ローカルに移行する理由

- **Gemini TTS**：`GEMINI_API_KEY` はローカルの `.env.local` にある。git 管理外なので、クラウドには届かない。
- **Codex 画像生成**：ChatGPT サブスクでログインした Codex CLI はローカルにある。クラウドでは OpenAI のホストが接続を拒否される。
- ローカルで作業すれば、画像生成（`codex exec`）、音声生成、Remotion のレンダーを同じ場所で回せる。

## ここまでの決定事項

| 項目 | 決定 |
|---|---|
| 画像生成 | Codex CLI（`codex exec`）を編集中に呼ぶ。`npm run img -- <shot-id>` |
| TTS | Gemini TTS。キーは `.env.local` の `GEMINI_API_KEY` から読む |
| 編集 | Remotion（`video/` の独立パッケージ） |
| 動く部品 | Claude Motion で作った MP4 を `assets/motion/` に置いて合成する |
| 未決 | BGM・効果音の調達先（U2）、Remotion ライセンスの名義（U4）、Omoidana 画面の扱い（U5） |

## ローカルで最初に確認すること

```bash
git fetch origin claude/jolly-johnson-22xkx9
git checkout claude/jolly-johnson-22xkx9
node -v            # 20 以上
ffmpeg -version    # 音声変換・書き出し用
codex --version    # ログイン済みであること
grep -c '^GEMINI_API_KEY=' .env.local   # 1 なら OK（値は表示しない）
```

## 次にやること（Phase 1）

1. `video/` に Remotion パッケージを初期化する。ルートの `tsconfig.json` の `exclude` に `"video"` を追加する。
2. `prompts/style/*.md`（W1〜W4・額縁）と `prompts/characters/wataru.md` を書く。
3. `tools/imagegen.mjs` を作り、`codex exec` で画像生成ができるか検証する。PLAN 2.1 の検証事項。
4. `tts/gemini.mjs` を作る（`.env.local` から読む。読み方は `scripts/verify-gemini-config.mjs` に揃える）。声の比較サンプルを作る（ボイス候補3つ × トーン2種）。
5. スタイルフレーム6枚と声サンプルを比較ページにまとめ、承認をもらう。

## 注意

- `.env.local`、`~/.codex/auth.json` などの認証情報は**コミットしない**。
- 参考リールの画面録画（clideo.com の透かし入り）はリポジトリに入れない。
