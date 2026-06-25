// Stripe 設定診断: シークレット値は表示しない。モードとPrice IDの実在のみ報告する。
const fs = require("fs");
const path = require("path");

function readEnv(p) {
  const out = {};
  try {
    const t = fs.readFileSync(p, "utf8");
    for (const line of t.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2].trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      out[m[1]] = v;
    }
  } catch (e) {
    /* ignore */
  }
  return out;
}

const envPath = path.join(__dirname, "..", ".env.local");
const env = readEnv(envPath);
const k = env.STRIPE_SECRET_KEY || "";
const mode = k.includes("_live_") ? "LIVE" : k.includes("_test_") ? "TEST" : "UNKNOWN";

console.log("env file:", fs.existsSync(envPath) ? ".env.local 検出" : ".env.local なし");
console.log("SECRET KEY mode:", mode, "(prefix:", (k.slice(0, 8) || "(空)") + "…)");

let Stripe;
try {
  Stripe = require("stripe");
} catch (e) {
  console.log("stripe パッケージ読込失敗:", e.message);
  process.exit(1);
}

const s = new Stripe(k);

(async () => {
  for (const n of ["STRIPE_PRICE_LIGHT", "STRIPE_PRICE_STANDARD", "STRIPE_PRICE_PREMIUM"]) {
    const id = env[n];
    if (!id) {
      console.log(n, "= MISSING");
      continue;
    }
    const looksPrice = id.startsWith("price_");
    try {
      const p = await s.prices.retrieve(id);
      console.log(n, "OK  unit=" + p.unit_amount + "  active=" + p.active + "  (" + mode + "モードに存在)");
    } catch (e) {
      const tag = looksPrice ? "price形式" : "price_でない(" + id.slice(0, 6) + "…)";
      console.log(n, "NG  [" + tag + "] →", String(e.message).split(".")[0]);
    }
  }
  try {
    await s.balance.retrieve();
    console.log("KEY 有効性: OK (Stripe API 応答あり)");
  } catch (e) {
    console.log("KEY 有効性: NG →", String(e.message).split(".")[0]);
  }
})();
