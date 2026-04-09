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

1. Open `http://localhost:3000/` and confirm `あなたの人生を絵本にしよう` is visible.
2. Start the interview and answer at least 3 questions.
3. Confirm the `このへんで絵本にする` button appears.
4. Click the button and confirm the `本当に終了しますか？` dialog appears.
5. Click `絵本にする` and confirm navigation to the style selection page.
6. Select 1 of the 12 styles and click `この絵柄でプランを選ぶ`.
7. On the plan selection page, confirm all 3 plans are shown and the recommendation badge matches the number of answers.
8. Select a plan, enter an email address, and click `お支払いへ進む`.
9. Confirm redirect to Stripe Checkout.
10. Complete payment with a Stripe test card.
11. Confirm the success page transitions into the book generation flow.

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
