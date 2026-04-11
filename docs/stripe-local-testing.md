# Stripe Local Testing

## Required Environment Variables

Copy `.env.example` to `.env.local` and set these values:

- `DATABASE_URL`
- `GEMINI_API_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_LIGHT`
- `STRIPE_PRICE_STANDARD`
- `STRIPE_PRICE_PREMIUM`
- `NEXT_PUBLIC_BASE_URL`
- `LEGAL_SELLER_NAME`
- `LEGAL_OPERATOR_NAME`
- `LEGAL_ADDRESS`
- `LEGAL_CONTACT_EMAIL`
- `LEGAL_ADDRESS_NOTE`
- `LEGAL_PHONE_NOTE`

## Stripe CLI Install on WSL2 / Ubuntu

```bash
curl -s https://packages.stripe.dev/api/security/keypair/stripe-cli-gpg/public \
  | gpg --dearmor \
  | sudo tee /usr/share/keyrings/stripe.gpg > /dev/null

echo "deb [signed-by=/usr/share/keyrings/stripe.gpg] https://packages.stripe.dev/stripe-cli-debian-local stable main" \
  | sudo tee /etc/apt/sources.list.d/stripe.list

sudo apt update
sudo apt install stripe
```

## Login

```bash
stripe login
```

The browser will open. Sign in to Stripe and approve the CLI session.

## Start Webhook Forwarding

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

Copy the printed `whsec_...` value into `.env.local` as `STRIPE_WEBHOOK_SECRET`.

Keep this terminal open while testing.

If Stripe CLI and the Next.js dev server are not running in the same network namespace, `localhost:3000` may not resolve correctly. In that case, try `host.docker.internal:3000` or the reachable WSL2 host IP instead.

## Start the Development Server

In a separate terminal:

```bash
cd /mnt/c/Users/s1598/storybook-app/omoide-ehon
npm run dev
```

## Manual Verification Flow

### Scenario 1: Existing Initial Purchase Flow

1. Open `http://localhost:3000/` and confirm `あなたの人生を絵本にしよう` is visible.
2. Start the interview and answer at least 3 questions.
3. Confirm the `このへんで絵本にする` button appears.
4. Click the button and confirm the `本当に終了しますか？` dialog appears.
5. Click `絵本にする` and confirm navigation to the style selection page.
6. Select 1 of the available styles and click `この絵柄でプランを選ぶ`.
7. On the plan selection page, confirm all 3 plans are shown and the recommendation badge matches the number of answers.
8. Select a plan, enter an email address, and click `お支払いへ進む`.
9. Confirm redirect to Stripe Checkout.
10. Complete payment with a Stripe test card.
11. Confirm the success page transitions into `/generate/[bookId]`.
12. After generation finishes, confirm the book opens and is visible in `/library`.

### Scenario 2: Shelf Creation and Join Flow

1. Open `http://localhost:3000/shelf/new`.
2. Enter a shelf name such as `2026同期会` and submit.
3. Confirm both of these URLs are displayed on the same screen:
   - Participation URL: `/join/[joinToken]`
   - Public shelf URL: `/shelf/[shareUuid]`
4. Open the participation URL in a new browser session.
5. Confirm the shelf name is shown and the author name input is required.
6. Enter an author name and start the interview.
7. Complete checkout with a test card.
8. Wait for generation to complete.
9. Open the public shelf URL and confirm the new book appears with:
   - author name
   - title
   - cover image
10. Confirm `generating` or `failed` books are not shown on the public shelf.
11. Repeat once with a normal flow that does not set `authorName` and confirm the public shelf shows `匿名`.

### Scenario 3: Regenerate Success Flow

1. Open an already completed or partial book at `/book/[bookId]`.
2. Confirm the regenerate card is visible and offers all 3 plans.
3. Start a regenerate checkout and complete payment.
4. Confirm checkout success copy changes to the regenerate wording.
5. Confirm verify redirects into `/generate/[newBookId]`, not directly to `/book/[newBookId]`.
6. After generation succeeds, confirm:
   - the old version is hidden from `/library`
   - the public shelf shows the new version
   - the old individual `/share/[uuid]` URL still opens the old version if it existed before

### Scenario 4: Regenerate Failure Flow

1. Start regenerate checkout for an existing completed book.
2. Force image generation failure using a temporary invalid `GEMINI_API_KEY` or equivalent local failure setup.
3. Confirm the new book does not replace the old book on `/library`.
4. Confirm the public shelf still shows the old version.
5. Confirm no empty slot or disappeared book is introduced on the shelf.

### Scenario 5: Viewer and Mobile Fallback

1. Open a completed book on desktop width (`>= 640px`).
2. Confirm the viewer shows a dedicated cover and then two-page spreads.
3. Confirm previous/next controls stop correctly at the beginning and end.
4. On desktop spreads, confirm narration reads the left page first and then the right page.
4. Resize to mobile width (`< 640px`).
5. Confirm the viewer falls back to a single-page layout.
6. Confirm navigation still works and content remains readable.

### Scenario 6: Existing Share URL Regression

1. Open an existing individual share URL `/share/[uuid]`.
2. Confirm the shared book still renders.
3. Confirm `/api/share/[uuid]` rejects invalid UUID strings such as `shelf`.

## Verification Record

### 2026-04-11

| Item | Result | Notes |
| --- | --- | --- |
| TypeScript compile | Pass | `npx tsc --noEmit` |
| Production build | Pass | `npm run build` |
| Shelf and regenerate automated tests | Pass | `gemini-image.test.ts`, `shelf-api.test.ts`, `process-payment.test.ts`, `prompts.test.ts` |
| Scenario 1 manual browser run | Pass | home から `POST /api/interviews` 200 -> interview 3回答 -> `絵本にする` -> style `storybook` -> light plan -> Stripe test card 決済 -> `checkout/success` -> `/generate/[bookId]` -> `/book/cmnt3rwxw001x128hzmxlkwzs` まで確認。`/library` に `おばあちゃんと夏の記憶` が追加表示された |
| Scenario 2 manual browser run | Pass | `/shelf/new` で作成した `2026同期会QA` に join。`QA 参加者` 名義で interview 3回答 -> style `storybook` -> light plan 決済 -> `/book/cmnt3gweo000x128hof7kuara` 生成完了まで確認。DB 上でも `authorName`, `interview.shelfId`, `shelfBooks` が期待どおり入り、`/shelf/206aa2b1-b4c8-4ac6-ac2f-dba9652cb2df` に `うみべの　きらきら` が表示された |
| Scenario 3 manual browser run | Pass | regenerate 決済完了後に `checkout/success?regen=true` -> `/generate/[newBookId]` -> `/book/[newBookId]` の自動遷移を確認。棚なし本で旧版 `isLatest=false` が落ちない実バグを発見し、`finalizeBookGeneration()` を TDD で修正。修正後、`cmnfa2dt2000mkgye6gn772ne -> cmnt38ftj000a128hw1qj8rck` で旧版非表示を確認。さらに棚付き本 `cmnt3gweo000x128hof7kuara -> cmnt3l75r0018128hutekgkpt` で公開棚が新版本へ差し替わることを確認 |
| Scenario 4 manual browser run | Pass | `localhost:3001` で `GEMINI_API_KEY=invalid-test-key` を上書きした dev server を起動して regenerate を実行。Stripe test card 決済後、`checkout/success?regen=true` 上で `自動的に返金されました。` 表示を確認。DB でも `payment.status=refunded`, `bookId=null`, `sourceBookId=cmnt3l75r0018128hutekgkpt` を確認し、public shelf は旧版 `うみのひのたからもの` のまま維持された |
| Scenario 5 manual browser run | Pass | `/book/[bookId]` で mobile 幅は 1 ページ、desktop 幅は 2 ページ見開きを確認。読み上げは左ページ本文 -> 右ページ本文の順で連結されることも確認 |
| Scenario 6 manual browser run | Pass | `共有リンクをつくる` で作成した `/share/bafe3d1c-063e-4bfe-a928-76cde39a83a6` を保持したまま棚付き regenerate を実行。public shelf は新版本 `うみのひのたからもの` に切り替わりつつ、旧 share URL は旧版本 `うみべの　きらきら` を引き続き開けることを確認。`/api/share/not-a-uuid` は 404、`/api/share/shelf/[uuid]` は 200 を確認 |

## Stripe Test Cards

| Card number | Expected result |
| --- | --- |
| `4242 4242 4242 4242` | Success |
| `4000 0000 0000 0002` | Card declined |
| `4000 0000 0000 3220` | 3D Secure authentication flow |

Use any future expiry date, any 3-digit CVC, and any postal code.

## Expected Webhook Output

The `stripe listen` terminal should show entries similar to:

```text
2026-04-06 07:30:00   --> checkout.session.completed [evt_xxx]
2026-04-06 07:30:00  <--  [200] POST http://localhost:3000/api/webhooks/stripe
```

## Pre-Production Checklist

- Switch Stripe from test mode to live mode
- Replace `sk_test_...` with `sk_live_...`
- Recreate live `Price ID`s
- Configure the production webhook URL
- Set `NEXT_PUBLIC_BASE_URL` to the production URL
- Replace SQLite with PostgreSQL or another production-safe database
- Update the legal disclosure values with real information
- Test image generation quality across all 12 styles
- Verify `GEMINI_API_KEY` is valid in the production environment
