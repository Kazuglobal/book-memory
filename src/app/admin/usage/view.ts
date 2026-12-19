import type { getAdminUsageMetrics } from "@/lib/adminUsageMetrics";
import type { getAdminAiBilling } from "@/lib/adminAiBilling";
import type { AdminPayments } from "@/lib/adminPayments";

type Usage = Awaited<ReturnType<typeof getAdminUsageMetrics>>;
type AiBilling = Awaited<ReturnType<typeof getAdminAiBilling>>;

const number = (value: number) => new Intl.NumberFormat("ja-JP").format(value);
const formattedTime = (value: string | null) => {
  if (!value) return "記録なし";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(date)
    : "不明";
};
function html(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}
function metric(label: string, value: number, hint = ""): string {
  return `<div class="metric"><dt>${label}</dt><dd>${number(value)}</dd>${hint ? `<dd class="hint">${hint}</dd>` : ""}</div>`;
}

export const USAGE_STYLE = `
:root{color-scheme:light;--ink:#1f292b;--muted:#485554;--paper:#fffdf7;--line:#dedfd4;--accent:#205746;--wash:#ebece0}
*{box-sizing:border-box}
body{margin:0;background:#f3f1e8;color:var(--ink);font:1rem/1.65 system-ui,sans-serif}
main{width:min(100% - 2rem,68rem);margin:0 auto;padding:2rem 0 3rem}
.eyebrow{font-weight:750;font-size:.78rem;letter-spacing:.12em;color:var(--accent);margin:0 0 .5rem}
h1{margin:0;line-height:1.22;font-size:clamp(1.85rem,4.5vw,3rem);letter-spacing:-.03em}
h2{font-size:1.3rem;margin:0}p{margin:.5rem 0;color:var(--muted)}time,.meta{font-variant-numeric:tabular-nums}
header{padding-bottom:1.25rem;border-bottom:1px solid var(--line)}
nav{display:flex;flex-wrap:wrap;gap:.45rem;margin:1rem 0}
nav a{display:inline-flex;min-height:44px;align-items:center;padding:.35rem .9rem;color:var(--accent);font-weight:700;border:1px solid var(--line);border-radius:.55rem;text-decoration:none;background:var(--paper)}
nav a[aria-current]{color:#fff;background:var(--accent);border-color:var(--accent)}a:focus-visible,[tabindex]:focus-visible{outline:3px solid #205746;outline-offset:2px}
section{margin-top:1.45rem;padding:clamp(1rem,3vw,1.5rem);border:1px solid var(--line);border-radius:.9rem;background:var(--paper)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr));gap:.6rem;margin:.85rem 0 0}
.metric{margin:0;padding:.65rem .8rem;background:var(--wash);border-radius:.55rem;min-width:0}
dt{font-size:.87rem;font-weight:650}dd{margin:0;font-weight:750;font-size:1.65rem;line-height:1.22;font-variant-numeric:tabular-nums}
dd.hint{margin-top:.25rem;font-size:.77rem;line-height:1.55;font-weight:500;color:var(--muted)}
.notice{padding:.7rem .85rem;border-radius:.55rem;background:#f8edcf;color:#503808;margin-top:.9rem}
.table-wrap{overflow:auto;margin-top:1rem}table{width:100%;border-collapse:collapse;text-align:left;min-width:25rem}
th,td{padding:.5rem .6rem;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}
thead th{font-size:.8rem;white-space:nowrap}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
small{display:block;color:var(--muted)}footer{margin-top:1.25rem;font-size:.85rem;color:var(--muted)}
@media(max-width:34rem){table{min-width:0}th,td{padding:.42rem .28rem}thead th{font-size:.73rem}}
`;

function money(minor: number, currency: string) {
  try {
    const format = new Intl.NumberFormat("ja-JP", { style: "currency", currency });
    return html(format.format(minor / (10 ** (format.resolvedOptions().maximumFractionDigits ?? 0))));
  } catch {
    return "未確認";
  }
}
function moneyMetric(label: string, amount: number, currency: string) {
  return `<div class="metric"><dt>${label}</dt><dd>${money(amount, currency)}</dd></div>`;
}

function billingSection(billing: AiBilling | null, periodDays: number) {
  const line = billing?.period;
  const body = billing?.available && billing.currency && line
    ? `<p class="meta">集計対象期間：${html(line.coveredFrom)} 〜 ${html(line.coveredThrough)}（日本時間・明細に反映済みの分のみ）</p>
${billing.reportAt ? `<p class="meta">集計に含まれた明細の最新処理時刻：${html(formattedTime(billing.reportAt))}（日本時間）</p>` : ""}
<dl class="cards">${moneyMetric("クレジット適用前", line.grossMinor, billing.currency)}
${moneyMetric("クレジット", line.creditsMinor, billing.currency)}${moneyMetric("適用後の利用額", line.netMinor, billing.currency)}</dl>`
    : '<p class="notice">AI API消費額は未確認です。おもいだな専用のGeminiプロジェクトの請求データを照合できていません。未計測を¥0とは表示しません。</p>';
  return `<section aria-labelledby="ai-billing"><h2 id="ai-billing">AI API消費額 <small>直近${periodDays}日の集計</small></h2>
<p>Google Cloud Billingに反映済みの利用明細を集計しています。対象期間の最終日まで明細が揃ったことを示すものではありません。税・請求書の最終金額やリアルタイム費用とは異なります。</p>${body}</section>`;
}

function paymentsSection(payments: AdminPayments | null, periodDays: number) {
  const customer = payments?.customers;
  const deposits = payments?.bankPayouts;
  const sales = customer?.available
    ? `<dl class="cards">${moneyMetric("お客さまの決済額", customer.totals.capturedYen, "JPY")}
${moneyMetric("返金済み", customer.totals.refundedYen, "JPY")}
${moneyMetric("返金差引後・手数料前", customer.totals.netBeforeFeesYen, "JPY")}</dl>
<p>${number(customer.totals.capturedCount)}件の決済を確認しました。</p>`
    : `<p class="notice">${customer?.reason === "limit" ?
      "この期間は安全に確認できる件数を超えています。短い期間を選んでください。" :
      "決済額と返金額を照合できません。¥0としては表示していません。"}</p>`;
  const bank = deposits?.available
    ? `<dl class="cards">${moneyMetric("Stripe上の振込済み（到着予定日）", deposits.paidYen, "JPY")}</dl>
<p>${number(deposits.count)}件（Stripeの到着予定日で集計）。銀行の実際の着金日は通帳等で確認してください。</p>`
    : '<p class="notice">銀行への入金額は未確認です。おもいだな専用と確認できたStripeアカウントの送金のみ表示します。</p>';
  return `<section aria-labelledby="payments"><h2 id="payments">決済と入金 <small>直近${periodDays}日</small></h2>
<p>期間中におもいだなで作成され、現在も記録が残る決済受付が対象です。その受付にひもづく決済・返金を表示します。実際に決済や返金が発生した日別の集計ではなく、銀行への入金とも別です。</p>
${sales}<h3>銀行への入金</h3>${bank}</section>`;
}

export function renderAdminUsage(report: Usage, payments: AdminPayments | null, aiBilling: AiBilling | null) {
  const { books, ai, periodDays, periodStartAt, asOf } = report;
  const nav = [7, 30, 90].map(days => `<a href="/admin/usage?days=${days}"${days === periodDays ? ' aria-current="page"' : ""}>${days}日</a>`).join("");
  const rows = ai.byOperation.map(item => `
<tr><th scope="row">${html(item.operation)}<small>${html(item.provider)} · ${html(item.model)}</small></th>
<td class="n">${number(item.requests)}</td><td class="n">${number(item.succeeded)}</td><td class="n">${number(item.failed)}</td></tr>`).join("");
  const usage = !ai.available
    ? '<p class="notice">API利用の集計を読み込めません。未計測を0件としては表示していません。</p>'
    : !ai.startedAt
      ? '<p class="notice">API利用の記録はまだありません。記録開始前にさかのぼって集計することはできません。</p>'
      : `<p class="meta">記録のある最初の日時：${formattedTime(ai.startedAt)}（日本時間）</p>
<dl class="cards">${metric("API呼び出し", ai.requests)}${metric("成功", ai.succeeded)}${metric("失敗", ai.failed)}</dl>
${rows ? `<div class="table-wrap" tabindex="0" role="region" aria-label="処理・モデル別の内訳">
<table><thead><tr><th scope="col">処理・モデル</th><th class="n" scope="col">呼び出し</th><th class="n" scope="col">成功</th><th class="n" scope="col">失敗</th></tr></thead><tbody>${rows}</tbody></table></div>`
  : '<p>この期間に記録された呼び出しはありません。</p>'}`;
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><title>利用状況 | おもいだな 管理者</title><style>${USAGE_STYLE}</style></head>
<body><main><header><p class="eyebrow">おもいだな / 管理者専用</p><h1>利用ダッシュボード</h1>
<p class="meta">本・API利用回数の集計時点：${formattedTime(asOf)}（日本時間）</p></header>
<nav aria-label="表示期間">${nav}</nav><p class="meta">表示期間の開始：${formattedTime(periodStartAt)}（日本時間）</p>
<section aria-labelledby="books"><h2 id="books">本の生成状況</h2><p>現在残っている本のデータを、生成状態ごとに集計しています。再生成分を含み、削除済みの本は含みません。</p>
<dl class="cards">${metric("全期間・生成完了", books.completed)}${metric("一部未完了", books.partial)}
${metric("生成中", books.generating)}${metric("生成失敗", books.failed)}
${books.other > 0 ? metric("その他の状態", books.other) : ""}${metric("全期間・記録数", books.total)}${metric(`直近${periodDays}日・作成日で集計`, books.createdInPeriod)}</dl></section>
<section aria-labelledby="api"><h2 id="api">AI API の利用 <small>直近${periodDays}日</small></h2>
<p>この仕組みで記録したAI呼び出しのみ。再試行も1回として数えます。成功はAPIが応答した回数で、本の完成件数や請求額ではありません。</p>
${usage}</section>${billingSection(aiBilling, periodDays)}${paymentsSection(payments, periodDays)}<footer>本のタイトルや本文、画像、メールアドレスは表示していません。管理者の確認はプライベートブラウズで行い、終了時はウィンドウを閉じてください。</footer></main></body></html>`;
}
