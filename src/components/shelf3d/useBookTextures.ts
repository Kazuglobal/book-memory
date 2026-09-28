"use client";

import { useEffect, useState } from "react";
import type * as THREE from "three";
import {
  drawCoverTypography,
  drawProceduralCover,
  drawSpine,
  type CoverArtInput,
} from "@/lib/shelf3d/coverCanvas";
import {
  COVER_TEXTURE_HEIGHT,
  COVER_TEXTURE_WIDTH,
  SPINE_TEXTURE_HEIGHT,
  SPINE_TEXTURE_WIDTH,
  applyCoverFit,
  asWebglImageUrl,
  createCanvasTexture,
  disposeTextures,
  loadImageTexture,
} from "@/lib/shelf3d/textures";

export interface BookTextureInput extends CoverArtInput {
  coverImagePath: string | null;
}

export interface BookTextures {
  /** 表紙の絵。AI生成画像、無ければ手続き的に描いたもの。 */
  cover: THREE.Texture | null;
  /** 表紙に重ねるタイトル文字（透明背景）。 */
  title: THREE.Texture | null;
  /** 背表紙。 */
  spine: THREE.Texture | null;
  /** AI生成画像を表示できているか。false のときはスクリムを弱める。 */
  hasGeneratedArt: boolean;
  ready: boolean;
}

const EMPTY: BookTextures = {
  cover: null,
  title: null,
  spine: null,
  hasGeneratedArt: false,
  ready: false,
};

/** CSS 変数で定義されたフォントスタックを canvas 用に解決する。 */
function resolveFontStack(variable: string, fallback: string): string {
  if (typeof window === "undefined") {
    return fallback;
  }
  const value = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim();
  return value.length > 0 ? value : fallback;
}

/**
 * 1冊分のテクスチャを用意する。
 *
 * enabled が false の間は何も作らない。棚に何十冊も並ぶので、
 * 画面外の本まで一斉に 512x768 のテクスチャを作ると VRAM を
 * すぐ食い潰す（1枚あたりミップマップ込みで約2MB）。
 */
export function useBookTextures(
  input: BookTextureInput,
  enabled: boolean
): BookTextures {
  const [textures, setTextures] = useState<BookTextures>(EMPTY);
  const { id, title, authorName, brandLabel, accentColor, spineColor, spineAspect, coverImagePath } =
    input;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const controller = new AbortController();
    let created: (THREE.Texture | null)[] = [];
    let cancelled = false;

    const build = async () => {
      // 文字を焼き込む前にフォントの読み込みを待つ。ここを待たないと
      // 全部の表紙がフォールバック書体で焼かれ、あとから直せない。
      if (typeof document !== "undefined" && document.fonts?.ready) {
        await document.fonts.ready;
      }
      if (cancelled) {
        return;
      }

      const displayFont = resolveFontStack(
        "--app-font-display",
        '"Yu Mincho", "Hiragino Mincho ProN", serif'
      );
      const bodyFont = resolveFontStack(
        "--app-font-body",
        '"Hiragino Kaku Gothic ProN", sans-serif'
      );
      const art: CoverArtInput = {
        id,
        title,
        authorName,
        brandLabel,
        accentColor,
        spineColor,
        spineAspect,
        displayFont,
        bodyFont,
      };

      const spine = createCanvasTexture(
        SPINE_TEXTURE_WIDTH,
        SPINE_TEXTURE_HEIGHT,
        (ctx, size) => drawSpine(ctx, art, size)
      );

      const imageUrl = asWebglImageUrl(coverImagePath);
      const loaded = imageUrl
        ? await loadImageTexture(imageUrl, { signal: controller.signal })
        : null;
      if (cancelled) {
        disposeTextures([spine, loaded?.texture ?? null]);
        return;
      }

      const hasGeneratedArt = loaded !== null;
      let cover: THREE.Texture | null = null;

      if (loaded) {
        applyCoverFit(
          loaded.texture,
          loaded.aspect,
          COVER_TEXTURE_WIDTH / COVER_TEXTURE_HEIGHT
        );
        cover = loaded.texture;
      } else {
        cover = createCanvasTexture(
          COVER_TEXTURE_WIDTH,
          COVER_TEXTURE_HEIGHT,
          (ctx, size) => drawProceduralCover(ctx, art, size)
        );
      }

      // 手続き的な表紙は drawProceduralCover の中でタイトルまで描いている。
      // 重ねると二重になるので、AI生成画像のときだけ文字の層を作る。
      const titleTexture = hasGeneratedArt
        ? createCanvasTexture(COVER_TEXTURE_WIDTH, COVER_TEXTURE_HEIGHT, (ctx, size) =>
            drawCoverTypography(ctx, art, size, { scrim: true })
          )
        : null;

      created = [cover, titleTexture, spine];

      if (cancelled) {
        disposeTextures(created);
        return;
      }

      setTextures({
        cover,
        title: titleTexture,
        spine,
        hasGeneratedArt,
        ready: true,
      });
    };

    void build();

    return () => {
      cancelled = true;
      controller.abort();
      disposeTextures(created);
      setTextures(EMPTY);
    };
  }, [
    enabled,
    id,
    title,
    authorName,
    brandLabel,
    accentColor,
    spineColor,
    spineAspect,
    coverImagePath,
  ]);

  return textures;
}
