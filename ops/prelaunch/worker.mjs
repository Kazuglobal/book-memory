import cover from "../../public/lp/covers/life/featured-flower-shop.webp";

const origin = "https://omoidana.com";
const disclosure = "/legal/tokusho";
const prices = `<ul><li>無料お試し（2ページ）　0円</li><li>ライト（6ページ）　680円</li><li>スタンダード（10ページ）　980円</li><li>プレミアム（16ページ）　1,480円</li><li>カスタム（17〜30ページ）　200円 ＋ 80円 × ページ数</li></ul>`;

function escapeText(value) {
  if (!value?.trim()) throw new Error("Public disclosure setting is missing");
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function layout(title, path, body) {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | おもいだな</title><link rel="canonical" href="${origin}${path}">
<style>
*{box-sizing:border-box}body{margin:0;background:#fcf9f2;color:#302a22;font:1rem/1.85 system-ui,sans-serif}header,main,footer{max-width:54rem;margin:auto;padding:1.25rem}header,footer{display:flex;align-items:baseline;justify-content:space-between;gap:1rem;flex-wrap:wrap}header{border-bottom:1px solid #d8cebc}.brand,h1,h2{font-family:serif}.brand{font-size:1.55rem;font-weight:bold;text-decoration:none}a{color:#574024;text-underline-offset:.2em}h1{font-size:clamp(1.8rem,5vw,2.9rem);line-height:1.35}h2{font-size:1.35rem;margin-top:2rem}p,ul{margin:.5rem 0 1rem}ul{padding-left:1.4rem}.intro{display:grid;grid-template-columns:1fr minmax(7rem,32%);align-items:center;gap:1.4rem}.intro img{width:100%;height:auto;border-radius:.3rem}footer{border-top:1px solid #d8cebc;margin-top:2rem}dt{font-weight:bold;margin-top:1.1rem}dd{margin:.2rem 0 .8rem;overflow-wrap:anywhere}@media(max-width:34rem){.intro{grid-template-columns:1fr}.intro img{max-width:10rem}}
</style></head><body><header><a class="brand" href="/">おもいだな</a><a href="${disclosure}">特定商取引法に基づく表記</a></header><main>${body}</main><footer>おもいだな<a href="${disclosure}">特定商取引法に基づく表記</a></footer></body></html>`;
}

const pages = new Map([
  ["/", "home"], ["/en", "en"],
  ...["/legal/privacy", "/legal/terms", "/support"].flatMap(path =>
    ["", "/en"].map(prefix => [prefix + path, (prefix + path).slice(1).replaceAll("/", "-")]))
]);

async function publicPage(request, env, filename) {
  const asset = await env.ASSETS.fetch(new Request(origin + "/" + filename + ".html", { method: request.method }));
  if (!asset.ok) return new Response(null, { status: 503 });
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const response = new Response(asset.body, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff"
  } });
  if (request.method === "HEAD") return response;
  const html = new HTMLRewriter().on("script", { element(el) { el.setAttribute("nonce", nonce); } });
  if (filename === "home" || filename === "en") {
    const notice = filename === "home"
      ? "見本の絵本を試し読みできます。本棚の作成・購入は受付開始前です。"
      : "Sample books are open to read. Shelf creation and purchases are coming soon.";
    html.on("head", { element(el) {
      el.append(`<style>body::before{content:"${notice}";display:block;padding:.55rem 1rem;background:#f4eddd;color:#302a22;text-align:center;font:500 .875rem/1.6 system-ui,sans-serif}</style>`, { html: true });
    } });
  }
  return html.transform(response);
}

function legal(env) {
  const operator = escapeText(env.LEGAL_OPERATOR_NAME);
  const contact = escapeText(env.LEGAL_CONTACT_EMAIL);
  return layout("特定商取引法に基づく表記", disclosure, `<h1>特定商取引法に基づく表記</h1><dl>
<dt>サービス名</dt><dd>おもいだな（デジタル絵本の制作・提供）</dd>
<dt>運営統括責任者</dt><dd>${operator}</dd>
<dt>販売業者の氏名・所在地・電話番号</dt><dd>ご請求があれば、購入のお申し込み前に確認できるよう、遅滞なく電子メールで開示します。</dd>
<dt>お問い合わせ・開示請求先</dt><dd><a href="mailto:${contact}">${contact}</a></dd>
<dt>販売価格（税込）</dt><dd>${prices}</dd>
<dt>販売価格以外に必要な料金</dt><dd>送料はかかりません。インターネット接続料・通信料はお客様のご負担です。</dd>
<dt>支払方法・支払時期</dt><dd>購入受付開始後は、購入手続きの完了時にクレジットカード（Stripe経由）で一括決済します。引き落とし日はカード会社により異なります。</dd>
<dt>商品の引渡し時期</dt><dd>決済完了後、数分以内にデジタル絵本を生成し、ブラウザで閲覧できるようになります。</dd>
<dt>返品・キャンセル</dt><dd>デジタルコンテンツの性質上、生成完了後のお客様都合による返品はお受けできません。決済後に絵本の生成が完了しなかった場合（一部のページの挿絵が生成できなかった場合を含みます）、または当方の責に帰すべき重複請求が確認された場合は、全額返金します。返金のお問い合わせは上記のメールアドレスで受け付けます。</dd></dl>`);
}

// Browsers use a single byte range for MP4 playback and scrubbing. Some
// ASSETS implementations return the full file even when a range was sent.
async function serveFilm(request, assets) {
  const response = await assets.fetch(request);
  if (response.status !== 200) return response;
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  const range = request.headers.get("range");
  const validator = request.headers.get("if-range");
  const size = Number(headers.get("content-length"));
  const match = range?.match(/^bytes=(\d*)-(\d*)$/i);
  if (request.method !== "GET" || !size || !match || (!match[1] && !match[2]) ||
      (validator && validator !== headers.get("etag") && validator !== headers.get("last-modified"))) {
    return new Response(response.body, { headers });
  }
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    await response.body.cancel();
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  // Stream the common initial bytes=0- request. Only partial reads need
  // a slice of the public film.
  const body = start === 0 && end === size - 1
    ? response.body
    : new Uint8Array(await response.arrayBuffer(), start, end - start + 1);
  return new Response(body, { status: 206, headers });
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === "omoidana.app" || url.hostname === "www.omoidana.com") {
      return Response.redirect(origin + url.pathname + url.search, 301);
    }
    if (!["GET", "HEAD"].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const headers = {
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    };
    if (url.pathname === "/cover.webp") {
      return new Response(request.method === "HEAD" ? null : cover, { headers: { ...headers, "Content-Type": "image/webp" } });
    }
    const path = url.pathname;
    if (pages.has(path)) return publicPage(request, env, pages.get(path));
    if (path === "/lp/film/omoidana.mp4") {
      return serveFilm(request, env.ASSETS);
    }
    if (path.startsWith("/_next/static/") || path.startsWith("/lp/") || path.startsWith("/style-previews/") ||
        path === "/book-foil.svg" || path === "/book-grain.svg" || path === "/og.jpg" || path === "/favicon.ico") {
      return env.ASSETS.fetch(request);
    }
    if (path === "/_next/image") {
      const image = url.searchParams.get("url") || "";
      if (/^\/lp\/(?:[\w-]+\/)*[\w-]+\.(webp|png|jpg)$/.test(image)) {
        return env.ASSETS.fetch(new Request(origin + image, { method: request.method }));
      }
    }
    if (["/legal", "/en/legal", "/en/legal/tokusho", disclosure + "/"].includes(path)) return Response.redirect(origin + disclosure + url.search, 301);
    if (["/shelf/new", "/en/shelf/new", "/library", "/en/library"].includes(path)) {
      const body = layout("受付開始前", path, '<h1>本棚の作成・購入は受付開始前です</h1><p>公開中の見本の本棚では、表紙を選んで絵本を試し読みできます。</p><a href="/">見本の本棚に戻る</a><p lang="en">Shelf creation and purchases are coming soon. <a href="/en">Read sample books in English</a>.</p>');
      return new Response(request.method === "HEAD" ? null : body, { status: 503, headers: { ...headers, "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8" } });
    }
    if (path !== disclosure) return new Response(null, { status: 404, headers });
    const body = legal(env);
    return new Response(request.method === "HEAD" ? null : body, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  }
};
