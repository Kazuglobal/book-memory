"use client";

/**
 * 3D本棚のテクスチャ生成・読み込み。three に触れる唯一の lib モジュール。
 *
 * 画像は必ず <img> 経由で読み込む。CSP が connect-src 'self' なので
 * fetch でバイト列を取りに行く経路は本番で塞がれており、また
 * canvas に描き込んで合成すると cross-origin 画像で canvas が汚染されて
 * texImage2D が SecurityError になる。そのため
 * 「AI生成画像はそのままテクスチャ、文字は別canvasの透明テクスチャ」
 * という二枚重ねにして、合成そのものを WebGL 側でやる。
 */

import * as THREE from "three";

/** 表紙テクスチャの解像度。2:3 に合わせる。 */
export const COVER_TEXTURE_WIDTH = 512;
export const COVER_TEXTURE_HEIGHT = 768;
/** 背表紙テクスチャの解像度。 */
export const SPINE_TEXTURE_WIDTH = 128;
export const SPINE_TEXTURE_HEIGHT = 1024;

export type CanvasDrawer = (
  ctx: CanvasRenderingContext2D,
  size: { width: number; height: number }
) => void;

function createCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** 2D canvas に描いた結果をテクスチャにする。 */
export function createCanvasTexture(
  width: number,
  height: number,
  draw: CanvasDrawer
): THREE.CanvasTexture | null {
  const canvas = createCanvas(width, height);
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) {
    return null;
  }

  draw(ctx, { width, height });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export interface ImageTextureResult {
  texture: THREE.Texture;
  /** 元画像のアスペクト比（幅 / 高さ）。表紙の切り抜き計算に使う。 */
  aspect: number;
}

/**
 * URL から画像テクスチャを読み込む。失敗しても throw せず null を返し、
 * 呼び出し側が手続き的な表紙にフォールバックできるようにする。
 *
 * crossOrigin='anonymous' を付けるのは、同一オリジンならクッキーが
 * そのまま送られ（credentials mode は same-origin になる）、万一
 * 別オリジンへリダイレクトされた場合は「汚染されたまま描画される」
 * のではなく「読み込み失敗」として検出できるため。
 */
export function loadImageTexture(
  url: string,
  options: { signal?: AbortSignal } = {}
): Promise<ImageTextureResult | null> {
  if (typeof Image === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;

    const finish = (result: ImageTextureResult | null) => {
      if (settled) {
        return;
      }
      settled = true;
      image.onload = null;
      image.onerror = null;
      options.signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };

    const onAbort = () => {
      image.src = "";
      finish(null);
    };

    if (options.signal?.aborted) {
      resolve(null);
      return;
    }
    options.signal?.addEventListener("abort", onAbort, { once: true });

    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => {
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      const aspect =
        image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1;
      finish({ texture, aspect });
    };
    image.onerror = () => finish(null);
    image.src = url;
  });
}

/**
 * 画像を平面いっぱいに「切り抜いて」貼るための repeat/offset を求める。
 * object-fit: cover と同じ考え方。
 */
export function applyCoverFit(
  texture: THREE.Texture,
  imageAspect: number,
  planeAspect: number
): void {
  texture.center.set(0.5, 0.5);
  if (imageAspect > planeAspect) {
    // 画像のほうが横長 → 左右を削る
    const scale = planeAspect / imageAspect;
    texture.repeat.set(scale, 1);
  } else {
    const scale = imageAspect / planeAspect;
    texture.repeat.set(1, scale);
  }
  texture.offset.set((1 - texture.repeat.x) / 2, (1 - texture.repeat.y) / 2);
  texture.needsUpdate = true;
}

/** GPU リソースを確実に解放する。棚は本の枚数だけテクスチャを持つので必須。 */
export function disposeTextures(
  textures: readonly (THREE.Texture | null | undefined)[]
): void {
  for (const texture of textures) {
    texture?.dispose();
  }
}

/**
 * 画像ルートに「リダイレクトせずバイトで返せ」と伝える。
 * 署名URL対応ドライバは既定で別オリジンへ302することがあるが、その転送先は
 * 別オリジンなので WebGL テクスチャとして使えない。
 */
export function asWebglImageUrl(path: string | null): string | null {
  if (!path) {
    return null;
  }
  if (!path.startsWith("/api/")) {
    return path;
  }
  return path.includes("?") ? `${path}&stream=1` : `${path}?stream=1`;
}
