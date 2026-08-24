/**
 * 画像配信の返し方（署名付きURLへ 302 する／自前でバイト列を流す）を決める。
 *
 * 署名URL対応の汎用remoteドライバでは既定は302。Cloudflare R2は非公開
 * バインディングを同一オリジンでストリームするため、この分岐を使わない。
 *
 * 例外は 3D本棚だけ。WebGL テクスチャは別オリジンへリダイレクトされると
 * canvas が汚染されて texImage2D が SecurityError になるため、
 * `?stream=1` を付けて同一オリジンのバイト列を要求する。
 */

/**
 * リクエストが「自分のページからの読み込み」かどうか。
 *
 * `?stream=1` は誰でも付けられるので、これが無いと外部サイトや素の curl から
 * アプリサーバにバイト中継を強制できてしまう（CDN オフロードの無効化）。
 * ブラウザが自動で付ける Sec-Fetch-Site / Origin だけを根拠にする。
 * どちらも無いリクエスト（curl 等）は「自分のページではない」と扱い、
 * 従来どおり 302 を返す。
 */
function isSameOriginBrowserRequest(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "same-origin") {
    return true;
  }

  // Sec-Fetch-* を送らない古いブラウザ向けの保険。crossOrigin 付きの
  // <img> は同一オリジンでも Origin を送る。
  const origin = request.headers.get("origin");
  if (!origin) {
    return false;
  }
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/** 署名付きURLへの 302 をやめて、同一オリジンでバイト列を返すべきか。 */
export function wantsSameOriginStream(request: Request): boolean {
  const url = new URL(request.url);
  if (url.searchParams.get("stream") !== "1") {
    return false;
  }
  return isSameOriginBrowserRequest(request);
}
