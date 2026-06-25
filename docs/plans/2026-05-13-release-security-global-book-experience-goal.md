# Goal: 安全に海外展開できるリアルな絵本プロダクトとしてリリースする

## Goal Statement

現在の `omoide-ehon` を、セキュリティ事故が起こりにくく、日本だけでなく海外ユーザーにも提供でき、さらに絵本の表紙とページめくりが実物の絵本に近い体験になる状態まで引き上げてリリースする。

この Goal は、後続作業の判断基準として使う。機能追加よりも、個人情報・決済・共有リンク・生成AI・本番データ永続化の安全性を優先する。

## Success Criteria

- 本番環境で SQLite とローカル `public/books` 保存に依存しない。
- 個人情報、決済、共有URL、編集権限、生成AI入力の主要な事故パターンに対策がある。
- API の認可、入力検証、rate limit、CSRF/Origin 対策、セキュリティヘッダーがリリース基準を満たす。
- 日本語と英語の UI、metadata、法務ページ、エラー文言、価格表示が提供される。
- Stripe の通貨、税、返金、領収、失敗時対応の運用が決まっている。
- 表紙は専用生成画像、紙質、背表紙、タイトル処理、影を持つ「絵本の表紙」として見える。
- ページめくりは、紙の厚み、反り、裏面、動的な影、reduced motion 対応を備える。
- `npm run build`、typecheck、unit tests、主要 E2E、Stripe test checkout、共有リンク、再生成、削除フローが通る。

## Working Phases

### Phase 1: Release Baseline and Threat Model

- 対象リリース範囲を `日本 + 英語圏` に定義する。
- 保護対象を整理する: interview answers, generated books, share links, owner cookies, Stripe sessions, emails, generated images, secrets.
- 信頼境界を整理する: browser, Next.js routes, Prisma DB, object storage, Stripe, Gemini, public share routes.
- `codex-security` を使って repository-scoped threat model と scan artifacts を作る。
- リリース判定 checklist を `docs/` に固定する。

### Phase 2: Production Data and Asset Architecture

- Prisma datasource を SQLite から production-ready DB に移行する。
- 候補は Postgres/Supabase/Neon/Prisma Postgres のいずれかを選ぶ。
- `bookAssetStorage` の local driver を本番 object storage driver に差し替える。
- 画像削除、期限切れ share link、backup/restore、migration deploy 手順を定義する。
- staging と production の env を分離する。

### Phase 3: Security Hardening

- 全 route handler の認可・入力検証・エラー応答を棚卸しする。
- Cookie ベースの編集 API に CSRF/Origin 検証を入れる。
- Checkout、interview creation、turn submission、shelf creation、share creation の rate limit を本番共有 store 前提にする。
- CSP を report-only で観測してから enforce に進める。
- HSTS、Permissions-Policy、Referrer-Policy、X-Content-Type-Options を本番向けに確定する。
- secret scan、dependency audit、Sentry/ログ監視、異常検知を CI/CD に入れる。

### Phase 4: Privacy, Legal, and Global Readiness

- `/ja` と `/en` の locale routing を導入する。
- UI copy、errors、metadata、OG、emails、legal pages を辞書化する。
- Privacy Policy、Terms、refund policy、data deletion request、AI data use disclosure を日英で整備する。
- GDPR/CCPA の対象可能性を確認し、削除・開示・訂正・問い合わせ導線を実装する。
- Stripe の複数通貨、billing address、tax handling、receipt、failed/refunded states を定義する。

### Phase 5: Realistic Book Cover and Page Turn

- 表紙生成を本文 1 ページ目の流用から専用 cover prompt に分離する。
- `CoverFace` を表紙専用コンポーネントとして強化する。
- 背表紙、紙厚、布/革/マット紙の質感、タイトル帯、光沢、ドロップシャドウを CSS/3D で表現する。
- `PageTurnOverlay` を紙の反り、裏面、折り目、動的影、ページ束の厚みが出る形に改善する。
- 低スペック端末と `prefers-reduced-motion` では自然に簡略化する。
- `Browser` plugin で desktop/mobile の視覚 QA、スクリーンショット、ページめくり動作確認を行う。

### Phase 6: Release Verification

- Security: `codex-security` scan, dependency audit, secret scan, route permission regression.
- Build: `npm run build`, TypeScript no-emit, focused and full Vitest.
- Browser QA: landing, interview, checkout, success, generation, book view, share view, shelf view.
- Payment QA: Stripe test checkout, webhook, duplicate payment, failed generation, refund state.
- International QA: `/ja`, `/en`, language switch, currency/amount display, legal links.
- Operational QA: logs, alerts, backup/restore, key rotation, incident response checklist.

## Default Tooling

- Use `codex-security` for threat modeling, finding discovery, validation, attack-path analysis, and security regression checks.
- Use `Browser` for local UI verification, screenshots, interaction QA, and visual checks for the realistic book experience.
- Use normal repository tests for build, type, route, and regression verification.

## Non-Goals For The First Release

- Full multi-region infrastructure.
- Native mobile apps.
- Enterprise SSO.
- Unlimited public gallery/search.
- Automated legal compliance without human review.

