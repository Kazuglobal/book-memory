#!/usr/bin/env node
// 新価格(定額3プラン)の Stripe Price を作成する。
//
// 設計上の安全策:
// - シークレットは .env.local を直読み(fs)する。process.env を使わないので、Windows
//   ユーザー環境変数 STRIPE_SECRET_KEY(live) が上書きして「TEST のつもりが LIVE を作る」
//   事故を防ぐ。
// - --test / --live の明示必須。.env.local のキー prefix と一致しなければ中断する。
// - tax_behavior:inclusive を常時明示する。manual 税モードでは無害、automatic では必須
//   (これを怠ると checkout.ts の amount_total 整合チェックで全決済が自動返金になる)。
// - 既存 Price から product を引き継ぐ。retrieve 失敗時は inline product_data で代替。
// - 既定では作成結果(新 Price ID)を出力するだけ。--write-env で .env.local の該当3行のみ
//   in-place 置換する(置換前に .env.local.bak を作成)。
// - シークレット値は一切出力しない(mode と prefix 8文字のみ)。

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Stripe from "stripe";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(__dirname, "..", ".env.local");
const AUDIT_PATH = path.join(__dirname, "..", "docs", "operations", "stripe-account-audit.md");

// 期待金額は src/lib/constants.ts(PRICING_PLANS) および
// scripts/verify-stripe-config.mjs と同一に保つこと。
const PLANS = [
  { key: "light", env: "STRIPE_PRICE_LIGHT", amount: 1280, productName: "ライトプラン" },
  { key: "standard", env: "STRIPE_PRICE_STANDARD", amount: 2480, productName: "スタンダードプラン" },
  { key: "premium", env: "STRIPE_PRICE_PREMIUM", amount: 3980, productName: "プレミアムプラン" },
];

const STRIPE_API_VERSION = "2026-03-25.dahlia";

function parseEnvFile(p) {
  const out = {};
  let raw = "";
  try {
    raw = fs.readFileSync(p, "utf8");
  } catch {
    return { out, raw, exists: false };
  }
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[m[1]] = v;
  }
  return { out, raw, exists: true };
}

function keyMode(secret) {
  if (/^(sk|rk)_live_/.test(secret)) return "live";
  if (/^(sk|rk)_test_/.test(secret)) return "test";
  return "unknown";
}

function die(msg) {
  console.error(`\n  中断: ${msg}\n`);
  process.exit(1);
}

const args = new Set(process.argv.slice(2));
const wantLive = args.has("--live");
const wantTest = args.has("--test");
const dryRun = args.has("--dry-run");
const writeEnv = args.has("--write-env");
const archiveOld = args.has("--archive-old");

if (args.has("--help")) {
  console.log(`Usage: node scripts/create-stripe-prices.mjs (--test|--live) [options]

新価格(light ¥1,280 / standard ¥2,480 / premium ¥3,980)の Stripe Price を作成する。

Required:
  --test            .env.local のキーが sk_test_/rk_test_ であることを要求して作成
  --live            .env.local のキーが sk_live_/rk_live_ であることを要求して作成

Options:
  --dry-run         API を呼ばず、検出したモード/税モード/旧ID/作成予定金額のみ表示
  --write-env       作成後、.env.local の STRIPE_PRICE_* 3行のみ in-place 置換(.bak 作成)
  --archive-old     作成後、旧 Price を active:false にアーカイブ
  --help            このヘルプを表示`);
  process.exit(0);
}

if (wantLive === wantTest) {
  die("--test か --live のどちらか一方を必ず指定してください。");
}
const expectedMode = wantLive ? "live" : "test";

const { out: env, raw: envRaw, exists } = parseEnvFile(ENV_PATH);
if (!exists) die(`.env.local が見つかりません: ${ENV_PATH}`);

const secret = (env.STRIPE_SECRET_KEY || "").trim();
const mode = keyMode(secret);
const taxMode = (env.STRIPE_TAX_MODE || "manual").trim().toLowerCase();

console.log("== Stripe Price 作成 ==");
console.log(`  .env.local        : 検出`);
console.log(`  SECRET KEY mode   : ${mode.toUpperCase()} (prefix: ${secret.slice(0, 8) || "(空)"}…)`);
console.log(`  STRIPE_TAX_MODE   : ${taxMode}`);
console.log(`  要求モード(flag)  : ${expectedMode.toUpperCase()}`);

if (mode === "unknown") {
  die("STRIPE_SECRET_KEY が sk_/rk_ で始まる有効な形式ではありません。");
}
if (mode !== expectedMode) {
  die(
    `モード不一致: .env.local は ${mode.toUpperCase()} ですが --${expectedMode} が指定されました。` +
      ` 事故防止のため作成しません。`
  );
}

if (taxMode === "manual") {
  console.log("\n  注意: tax_mode=manual のため automatic_tax は無効。tax_behavior は実質無視され、");
  console.log("        amount_total == unit_amount になります。inclusive 設定は将来 automatic に");
  console.log("        切替えても安全なよう常時付与します。");
} else if (taxMode === "automatic") {
  console.log("\n  注意: tax_mode=automatic。tax_behavior:inclusive が必須(これが正しく付与されないと");
  console.log("        全決済が整合チェックで自動返金になる)。本スクリプトは inclusive を明示します。");
}

console.log("\n  作成予定:");
for (const p of PLANS) {
  console.log(`    ${p.key.padEnd(9)} ¥${p.amount}  (旧: ${env[p.env] || "(未設定)"})`);
}

if (dryRun) {
  console.log("\n  --dry-run のため API 呼び出しなし。終了します。");
  process.exit(0);
}

const stripe = new Stripe(secret, {
  apiVersion: STRIPE_API_VERSION,
  maxNetworkRetries: 2,
});

async function resolveProductId(oldPriceId, plan) {
  if (oldPriceId && oldPriceId.startsWith("price_")) {
    try {
      const old = await stripe.prices.retrieve(oldPriceId);
      const productId = typeof old.product === "string" ? old.product : old.product?.id;
      if (productId) {
        console.log(`    ${plan.key}: 旧 Price から product ${productId} を継承`);
        return { product: productId };
      }
    } catch (e) {
      console.log(`    ${plan.key}: 旧 Price retrieve 失敗 (${String(e.message).split(".")[0]}) → 新規 product を作成`);
    }
  } else {
    console.log(`    ${plan.key}: 旧 Price ID 未設定 → 新規 product を作成`);
  }
  return { product_data: { name: `おもいで絵本 ${plan.productName}` } };
}

async function main() {
  console.log("\n  Price を作成しています...\n");
  const created = {};
  for (const plan of PLANS) {
    const productRef = await resolveProductId(env[plan.env], plan);
    const price = await stripe.prices.create({
      currency: "jpy",
      unit_amount: plan.amount,
      tax_behavior: "inclusive",
      nickname: `${plan.productName} ¥${plan.amount} (inclusive)`,
      ...productRef,
    });
    created[plan.env] = price.id;
    console.log(`  OK  ${plan.key.padEnd(9)} ${price.id}  ¥${price.unit_amount}  tax=${price.tax_behavior}  livemode=${price.livemode}`);
  }

  console.log("\n== 新 Price ID (dotenv) ==\n");
  for (const plan of PLANS) {
    console.log(`${plan.env}=${created[plan.env]}`);
  }

  if (archiveOld) {
    console.log("\n  旧 Price をアーカイブ(active:false)しています...");
    for (const plan of PLANS) {
      const oldId = env[plan.env];
      if (oldId && oldId.startsWith("price_") && oldId !== created[plan.env]) {
        try {
          await stripe.prices.update(oldId, { active: false });
          console.log(`  archived  ${plan.key.padEnd(9)} ${oldId}`);
        } catch (e) {
          console.log(`  skip      ${plan.key.padEnd(9)} ${oldId} (${String(e.message).split(".")[0]})`);
        }
      }
    }
  }

  if (writeEnv) {
    fs.writeFileSync(`${ENV_PATH}.bak`, envRaw, "utf8");
    let next = envRaw;
    for (const plan of PLANS) {
      const re = new RegExp(`^\\s*${plan.env}\\s*=.*$`, "m");
      const line = `${plan.env}=${created[plan.env]}`;
      next = re.test(next) ? next.replace(re, line) : `${next.replace(/\s*$/, "\n")}${line}\n`;
    }
    fs.writeFileSync(ENV_PATH, next, "utf8");
    console.log(`\n  .env.local を更新しました (バックアップ: .env.local.bak)。`);
  } else {
    console.log("\n  .env.local は未変更です。上記3行を反映するには --write-env を付けて再実行するか、手動で貼り替えてください。");
  }

  console.log("\n  次のステップ:");
  console.log(`    1. npm run stripe:verify -- --${expectedMode}   (金額/通貨/モード一致を確認)`);
  console.log(`    2. dev server + stripe listen + 実 4242 決済で amount_total == 金額 を確認`);
  console.log(`    3. ${path.relative(path.join(__dirname, ".."), AUDIT_PATH)} の Price ID を新値に更新`);
}

main().catch((e) => {
  console.error(`\n  作成失敗: ${e.message}`);
  process.exit(1);
});
