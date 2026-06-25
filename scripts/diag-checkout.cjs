// アプリと同じ stripe.checkout.sessions.create を実際に叩いて成否を確認する（テストモード・課金は発生しない）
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
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      out[m[1]] = v;
    }
  } catch (e) {}
  return out;
}

const env = readEnv(path.join(__dirname, "..", ".env.local"));
const Stripe = require("stripe");
const s = new Stripe(env.STRIPE_SECRET_KEY || "");

(async () => {
  for (const plan of ["STRIPE_PRICE_LIGHT", "STRIPE_PRICE_STANDARD", "STRIPE_PRICE_PREMIUM"]) {
    const price = env[plan];
    try {
      const session = await s.checkout.sessions.create({
        mode: "payment",
        line_items: [{ price, quantity: 1 }],
        success_url: "http://localhost:3000/checkout/success?session_id={CHECKOUT_SESSION_ID}",
        cancel_url: "http://localhost:3000/",
      });
      console.log(plan, "=> セッション作成 OK", session.id.slice(0, 14) + "…");
    } catch (e) {
      console.log(plan, "=> セッション作成 NG:", String(e.message).split("\n")[0]);
    }
  }
})();
