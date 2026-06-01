# カスタムページ数プラン追加（最終版）

## Context

`omoide-ehon` の料金プランは現在 `light(4p/¥300)`, `standard(6p/¥500)`, `premium(10p/¥980)` の3つに固定 (`src/lib/constants.ts:82`)。10ページ超や任意ページ数の需要に応えるため、**4〜30ページの範囲で自由に選べる「カスタム」プランを追加**する。料金は API 原価（Gemini text 1回 + image N回 + リトライ最大2回・並列2）と既存単価（¥75〜¥98/ページ）を踏まえ、**ベース ¥300 + ¥80/ページ** の動的計算 (例: 4p=¥620 / 10p=¥1,100 / 20p=¥1,900 / 30p=¥2,700)。既存3プランは固定バンドル割としてそのまま維持。

API 原価根拠: Gemini Flash image ≈ ¥6/枚 × リトライ・並列で ~¥18/ページ。ベース ¥300 で運用費 + Stripe 手数料 (3.6%) を吸収。

## レビュー指摘の反映方針

Codex の3回のレビューで挙がった全指摘を採用:
1. **型の一貫性破壊** → `PricingPlan` を変えず別型 `CheckoutPlan` を導入
2. **Webhook の source-of-truth 徹底** → `plan / pageCount / amountYen / illustrationStyle / sourceBookId / type` 全項目を `payment` 行を真実として処理
3. **チェックアウトの先行参照** → 固定プラン専用 lookup を分岐内側へ
4. **テスト計画拡張** → 純粋関数 + 初回 checkout 正常系 + 再生成 + Webhook + verify + processPayment まで全層
5. **PricingTable の型対応** → `PRICING_PLANS` index ではなく `CheckoutPlan` ベースの表示用配列に再構成
6. **processPayment の挙動変更テスト追加** → custom が `pageCount` 引数のまま `generateBookContent` に渡るケースを追加
7. **`metadata.type` 経由で再生成判定すると sourceBookId 検証をすり抜ける** → `payment.type` を真実の源にし、`metadata.type === payment.type` 一致検証を追加
8. **verify フォールバックが整合性チェックを迂回する** → 整合性検証を共通関数 `assertPaymentMatchesStripeSession()` に切り出し、Webhook と verify の両方から呼ぶ

## 実装手順

### Phase 1: 型・定数・バリデーション

#### `src/lib/constants.ts`
- `PRICING_PLANS` と `PricingPlan` 型は**変更しない**（固定3プラン専用、index 安全性を保つ）
- 追加:
  ```ts
  export const CUSTOM_PLAN_KEY = "custom" as const;
  export type CustomPlanKey = typeof CUSTOM_PLAN_KEY;
  export type CheckoutPlan = PricingPlan | CustomPlanKey;

  export const CUSTOM_PLAN_CONFIG = {
    label: "カスタム",
    minPages: 4,
    maxPages: 30,
    basePriceYen: 300,
    perPagePriceYen: 80,
  } as const;

  export function calculateCustomPriceYen(pageCount: number): number {
    return CUSTOM_PLAN_CONFIG.basePriceYen
         + CUSTOM_PLAN_CONFIG.perPagePriceYen * pageCount;
  }

  export function isCustomPlan(plan: string): plan is CustomPlanKey {
    return plan === CUSTOM_PLAN_KEY;
  }
  ```

#### `src/lib/validation.ts`
- 既存 `isValidPricingPlan(plan): plan is PricingPlan` は**変更しない**
- 追加:
  ```ts
  export function isValidCheckoutPlan(plan: string): plan is CheckoutPlan {
    return isValidPricingPlan(plan) || isCustomPlan(plan);
  }
  export function isValidCustomPageCount(n: unknown): n is number {
    return typeof n === "number"
      && Number.isInteger(n)
      && n >= CUSTOM_PLAN_CONFIG.minPages
      && n <= CUSTOM_PLAN_CONFIG.maxPages;
  }
  // payment.type は DB 上 String なので明示バリデーションを追加
  export type PaymentType = "initial" | "regenerate";
  export function isValidPaymentType(t: string | null | undefined): t is PaymentType {
    return t === "initial" || t === "regenerate";
  }
  ```

#### `src/types/index.ts`
- `CheckoutPlan` を export
- `CheckoutRequest` に `customPageCount?: number` を追加（`plan` は `string` のまま）

#### `src/lib/checkout.ts`
- `validateCheckoutRequest()` を `isValidCheckoutPlan` 基準に変更し、custom の場合のみ `customPageCount` を `isValidCustomPageCount` で必須検証
- `getPageCountForPlan(plan, customPageCount?)` を再定義（custom 分岐 + isValidPricingPlan ガード）
- `getPriceYenForPlan(plan, pageCount?)` を新規追加
- `recommendPlan()` は固定3プランのまま（custom はオプトイン）

### Phase 2: チェックアウト API（lookup を分岐内側へ）

#### `src/app/api/checkout/route.ts`
**現状の問題箇所** (`route.ts:41-44, 125, 177`): `priceId = getStripePrices()[planKey]` と `PRICING_PLANS[planKey].priceYen` を分岐前で取得しているため custom で undefined になる。

**改修**:
- 分岐前の処理を「`pageCount` と `amountYen` をプラン別に解決」のみに:
  ```ts
  const pageCount = getPageCountForPlan(plan, body.customPageCount);
  if (pageCount === null) return 400;
  const amountYen = getPriceYenForPlan(plan, pageCount);
  if (amountYen === null) return 400;
  ```
- `paymentData.amountYen` は `amountYen` を使う（`PRICING_PLANS[planKey].priceYen` 直参照を撤廃）
- `sessionMetadata.pageCount` は計算済みの `pageCount` を使用
- `stripe.checkout.sessions.create()` の `line_items` をプラン別に組み立て:
  ```ts
  const lineItem = isCustomPlan(plan)
    ? {
        price_data: {
          currency: "jpy",
          unit_amount: amountYen,
          product_data: {
            name: `おもいで絵本 カスタム (${pageCount}ページ)`,
            description: "ご指定ページ数で生成",
          },
        },
        quantity: 1,
      }
    : { price: getStripePrices()[plan as PricingPlan], quantity: 1 };
  ```
- 初回 / 再生成の両分岐で同じ `pageCount` / `amountYen` 変数を使い回し、回帰を防ぐ
- **`sessionMetadata.type` を両経路で必須化**: 現状は再生成側のみ `type: "regenerate"` を入れているが、初回側にも `type: "initial"` を明示的に入れる。これにより Webhook 側で `metadata.type === payment.type` を補完なしの厳密比較できる

### Phase 3: 整合性検証を共通関数化し、Webhook + verify の両方を payment 真実主義に

#### `src/lib/checkout.ts` に共通関数を追加
```ts
import type { Stripe } from "stripe";
import type { Payment } from "@prisma/client";

export type PaymentMismatchReason =
  | "plan" | "pageCount" | "amount" | "style" | "type" | "sourceBook" | "planConfig";

export function assertPaymentMatchesStripeSession(
  payment: Payment,
  session: Stripe.Checkout.Session,
  metadata: Record<string, string> | null
): { ok: true } | { ok: false; reason: PaymentMismatchReason } {
  const metaPageCount = metadata?.pageCount ? parseInt(metadata.pageCount, 10) : null;

  if (metadata?.plan !== payment.plan) return { ok: false, reason: "plan" };
  if (metaPageCount !== payment.pageCount) return { ok: false, reason: "pageCount" };
  if (session.amount_total !== payment.amountYen) return { ok: false, reason: "amount" };
  if (metadata?.illustrationStyle !== payment.illustrationStyle) return { ok: false, reason: "style" };
  // payment.type 自体の型バリデーション（DB は String なので不正値ガード）
  if (!isValidPaymentType(payment.type)) return { ok: false, reason: "type" };
  // type は初回/再生成の両経路で必ず metadata に入れる前提で生値比較
  if (metadata?.type !== payment.type) return { ok: false, reason: "type" };
  if (payment.type === "regenerate" && metadata?.bookId !== payment.sourceBookId) {
    return { ok: false, reason: "sourceBook" };
  }

  if (isCustomPlan(payment.plan)) {
    if (!isValidCustomPageCount(payment.pageCount)) return { ok: false, reason: "planConfig" };
    if (calculateCustomPriceYen(payment.pageCount) !== payment.amountYen) {
      return { ok: false, reason: "planConfig" };
    }
  } else if (isValidPricingPlan(payment.plan)) {
    if (PRICING_PLANS[payment.plan].pages !== payment.pageCount) return { ok: false, reason: "planConfig" };
    if (PRICING_PLANS[payment.plan].priceYen !== payment.amountYen) return { ok: false, reason: "planConfig" };
  } else {
    return { ok: false, reason: "plan" };
  }
  return { ok: true };
}
```

#### `src/app/api/webhooks/stripe/route.ts`
- `checkoutType` を `metadata.type` から決めるのを撤廃し、`payment.type` を使う
- `assertPaymentMatchesStripeSession(payment, session, metadata)` を呼び、不一致時は 400
- `processPaymentAndGenerateBook()` には全て `payment.*` を渡す（**`as` キャストではなく `isValidPaymentType` ガード経由で型を絞る**）:
  ```ts
  if (!isValidPaymentType(payment.type)) return 400; // 防御
  await processPaymentAndGenerateBook({
    paymentId: payment.id,
    stripePaymentIntentId,
    interviewId: payment.interviewId,
    illustrationStyle: payment.illustrationStyle,
    plan: payment.plan,
    pageCount: payment.pageCount,
    type: payment.type, // ガード後は narrow される
    sourceBookId: payment.sourceBookId,
  });
  ```
- verify 側 (`verify/route.ts:122` の `(payment.type as ...) ?? "initial"` フォールバック) も `isValidPaymentType` ガードに置き換え、不正値はエラー扱い

#### `src/app/api/checkout/verify/route.ts`
- `verify/route.ts:100-124` のフォールバック経路で、`stripe.checkout.sessions.retrieve(sessionId)` の戻り値を使って `assertPaymentMatchesStripeSession(payment, session, session.metadata)` を呼ぶ
- **不一致時のレスポンス契約を既存に合わせる**: verify は既存の `getCheckoutSuccessPageStatus()` (`src/lib/checkout.ts:68`) と整合させ、`HTTP 200 + { success: true, data: { status: "error" } }` を返す（フロントの success ページはこれを「決済失敗」として扱う）。HTTP 400 にすると success ページが「通信エラー」と誤認するため避ける
- 不一致時は `processPaymentAndGenerateBook` を呼ばず**何も書き込まない**:
  - **重要**: `payment.status = "failed"` 等の terminal 状態への更新は**禁止**。`shouldProcessWebhook()` は `pending` のときしか true を返さない (`src/lib/checkout.ts:41`) ため、verify が先に走って `failed` にすると、その後の Stripe Webhook 再送 (`webhooks/stripe/route.ts:61`) が無視され回復不能になる
  - したがって verify の mismatch では `payment.status` は `pending` のまま保持し、UI への一時的な表示として `status: "error"` を返すのみ
  - これにより Webhook 側で再処理の余地が残り、Webhook と verify の二重安全網が衝突しない
  - 同様の理由で、Webhook 側の mismatch でも `payment.status` を `failed` に更新せず HTTP 400 を返すだけに留める（Stripe の再送に任せる）。本当に解決不能な不正は手動オペレーションでの調査対象とする
- 既に `payment.*` を渡している部分は維持
- **Webhook と verify でレスポンスコードが異なる**: Webhook は HTTP 400 (Stripe が再送する仕様を活かす) / verify は HTTP 200 + status:"error" (フロント契約維持) と意図的に分ける
- **UX 合意事項**: `src/app/checkout/success/page.tsx:45` は `status: "error"` を受けた時点でポーリングを止めエラー画面に遷移する。verify mismatch では裏で Webhook 再送により復旧する可能性があるが、**success ページは現状仕様のまま**（即エラー表示）で進める。金銭誤送金リスクを最優先した安全策として合意済み

#### `src/lib/processPayment.ts:169-171`
- `const planKey = plan as PricingPlan` キャストを削除
- `const resolvedPageCount = PRICING_PLANS[planKey]?.pages ?? pageCount` を **`const resolvedPageCount = pageCount`** に置き換え（呼び出し元 = Webhook で検証済み）
- `style` の `as IllustrationStyle` も `isValidIllustrationStyle()` ガード化（ついで対応）

### Phase 4: UI

#### `src/components/PlanSelector.tsx`
- `selected` の型を `CheckoutPlan | null`
- `PLAN_COLORS` に `custom: { bg: "from-candy/20 to-candy/5", border: "border-candy", badge: "bg-candy" }` を追加
- 4枚目のカード（custom）追加: 選択時にページ数 `<input type="range" min={4} max={30}>` を表示し、`calculateCustomPriceYen(pageCount)` で動的価格表示
- グリッドを `sm:grid-cols-2 lg:grid-cols-4` に変更
- POST body に `plan === "custom"` のとき `customPageCount` を含める

#### `src/components/lp/PricingTable.tsx`
**型問題への対応**: `PRICING_PLANS` index 前提を脱し、表示用の `PlanDisplay` 型配列に再構成:
```ts
type PlanDisplay = {
  key: CheckoutPlan;
  label: string;
  priceLabel: string;       // "¥300" or "¥620〜¥2,700"
  pageLabel: string;        // "4ページ仕上げ" or "4〜30ページ自由設定"
  description: string;
  highlights: string[];
  recommended?: boolean;
  cta: string;
};
const PLANS: PlanDisplay[] = [
  { key: "light", ... },
  { key: "standard", ..., recommended: true },
  { key: "premium", ... },
  { key: "custom", priceLabel: "¥620〜¥2,700", pageLabel: "4〜30ページ自由設定", ... },
];
```
- `PRICING_PLANS[key]` 直参照を撤廃、`PLANS.map(...)` で描画

#### `src/components/RegenerateCheckoutCard.tsx`
- 同様に custom カード対応（再生成も任意ページ数を選択可能に）

### Phase 5: テスト

#### 純粋関数テスト（**配置は `src/__tests__/` 直下に統一**、既存の `src/__tests__/checkout.test.ts:1` と並べる）
- `src/__tests__/validation.test.ts` を新規作成（または既存ファイルがあればそれに追記）: `isValidCheckoutPlan`, `isValidCustomPageCount`, **`isValidPaymentType`** の境界値 (3, 4, 30, 31, 非整数, undefined / "initial", "regenerate", 不正値)
- 既存 `src/__tests__/checkout.test.ts` に追記: `getPageCountForPlan` / `getPriceYenForPlan` / `calculateCustomPriceYen` の固定 + custom 両系統 / `validateCheckoutRequest` で custom + customPageCount 不正時 400 / `assertPaymentMatchesStripeSession` の全 reason 分岐

#### 既存 API ルートテスト拡張
- **初回 checkout 正常系** (`src/__tests__/checkout-route-errors.test.ts:30` 系統):
  - `plan: "custom", customPageCount: 15, type: undefined` で Stripe `line_items` が `price_data: { unit_amount: 1500 }` 経路、`Payment.amountYen=1500, pageCount=15, plan="custom"` が DB 保存
  - `plan: "custom"` で `customPageCount` 欠落 → 400
  - `plan: "custom", customPageCount: 31` → 400
  - `plan: "custom", customPageCount: 3` → 400
- **再生成 checkout 正常系** (`src/__tests__/checkout-route-regenerate.test.ts:49,117` 系統):
  - `plan: "custom", customPageCount: 20, type: "regenerate"` で `line_items` `unit_amount: 1900` / `Payment.amountYen=1900, pageCount=20`
- **Webhook** (`src/__tests__/stripe-webhook-route.test.ts:41` 系統):
  - custom で payment 行と全項目一致 → `processPaymentAndGenerateBook` が `pageCount=15, plan="custom", illustrationStyle=payment.style, type=payment.type` で呼ばれる
  - `metadata.pageCount` 改ざん → 400 (process 未呼び出し)
  - `session.amount_total` 改ざん → 400
  - `metadata.plan` 改ざん → 400
  - `metadata.illustrationStyle` 改ざん → 400
  - `metadata.type` 改ざん（payment.type=regenerate なのに metadata.type=initial） → 400
  - 再生成で `metadata.bookId !== payment.sourceBookId` → 400
- **verify** (`src/__tests__/checkout-verify-route.test.ts` 新規 or 既存拡張):
  - Webhook 遅延フォールバック経路で `session.amount_total !== payment.amountYen` → **HTTP 200 + `{ success: true, data: { status: "error" } }`** で `processPaymentAndGenerateBook` 未呼び出し
  - 同 mismatch ケースで `payment.status` が **`pending` のまま保持される**ことを確認（Webhook 再送経路を潰さないため）
  - mismatch 後に Webhook が正常な session で来た場合 → 通常通り処理される（pending → paid 遷移）
  - 同経路で全項目一致 → 正常に process 呼び出し
  - custom plan で正常系（payment.plan="custom", payment.pageCount=15, session.amount_total=1500） → process 呼び出し
  - `metadata.type !== payment.type` → HTTP 200 + `status: "error"`

#### `processPayment` テスト追加 (`src/__tests__/process-payment.test.ts:58` 系統)
- `plan: "custom", pageCount: 15` を渡すと `generateBookContent(turns, style, 15)` が呼ばれることを検証（`PRICING_PLANS` lookup フォールバックに頼らないことを担保）
- `plan: "custom", pageCount: 4` / `30` の境界値も同様

#### 手動 E2E（dev サーバー）
1. `npm run dev` → `/plan-select/[id]` でカスタム選択
2. ページ数 15 → 価格 ¥1,500 表示確認
3. Stripe テスト決済 (`4242 4242 4242 4242`)
4. `prisma studio` で `Payment.amountYen=1500, pageCount=15, plan="custom"` 確認
5. `stripe listen --forward-to localhost:3000/api/webhooks/stripe` で `payment mismatch` ログが出ないこと
6. `/generate/[bookId]` で 15 ページ生成完了確認
7. クライアント改ざん耐性: DevTools で `customPageCount: 100` 送信 → 400 で弾かれる

## DB マイグレーション
不要（`Payment.plan: String`, `Payment.pageCount: Int` 既存スキーマで対応可能）

## 影響を受けない既存ユーティリティ
- `prompts.ts:51` `buildBookGenerationPrompt(turns, style, pageCount)` — 既に動的化済み
- `geminiText.ts:48` `validPages.slice(0, pageCount)` — そのまま動作
- `geminiImage.ts` の並列・リトライ — そのまま動作
