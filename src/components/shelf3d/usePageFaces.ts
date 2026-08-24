"use client";

import { useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import { drawPageText } from "@/lib/shelf3d/pageCanvas";
import {
  applyCoverFit,
  asWebglImageUrl,
  createCanvasTexture,
  disposeTextures,
  loadImageTexture,
} from "@/lib/shelf3d/textures";

/** 本文テクスチャの解像度。ページ下部の帯だけを描くので横長。 */
const TEXT_TEXTURE_WIDTH = 512;
const TEXT_TEXTURE_HEIGHT = 360;

export interface PageFace {
  index: number;
  text: THREE.Texture | null;
  image: THREE.Texture | null;
}

export interface PageSource {
  index: number;
  text: string;
  imagePath: string | null;
}

/** 画像プレーンの縦横比。テクスチャの切り抜き計算に使う。 */
export const PAGE_IMAGE_ASPECT = 1.1 / 0.92;

const EMPTY_FACES: ReadonlyMap<number, PageFace> = new Map();

/**
 * 見開きの前後だけページのテクスチャを用意する。
 *
 * 30ページの絵本で全ページ分の画像テクスチャを常駐させると
 * 100MB 単位の VRAM を持っていかれるので、読んでいる場所の
 * 周辺だけを作って、離れたものは捨てる。
 *
 * 返す Map は毎回新しいインスタンスにする。同じ Map を書き換えて
 * 返すと、受け取り側の useMemo が「変わっていない」と判断して
 * 読み込み済みのページが画面に出てこない。
 */
export function usePageFaces(
  pages: readonly PageSource[],
  centerIndex: number,
  radius: number,
  fontFamily: string
): ReadonlyMap<number, PageFace> {
  const cacheRef = useRef(new Map<number, PageFace>());
  const [faces, setFaces] = useState<ReadonlyMap<number, PageFace>>(EMPTY_FACES);

  useEffect(() => {
    const cache = cacheRef.current;
    let cancelled = false;
    const controller = new AbortController();

    const low = centerIndex - radius;
    const high = centerIndex + radius;

    const publish = () => {
      if (!cancelled) {
        setFaces(new Map(cache));
      }
    };

    // 範囲から外れたものを解放する。
    let changed = false;
    for (const [index, face] of cache) {
      if (index < low || index > high) {
        disposeTextures([face.text, face.image]);
        cache.delete(index);
        changed = true;
      }
    }
    if (changed) {
      publish();
    }

    const wanted = pages.filter(
      (page) => page.index >= low && page.index <= high && !cache.has(page.index)
    );

    if (wanted.length > 0) {
      const build = async () => {
        if (typeof document !== "undefined" && document.fonts?.ready) {
          await document.fonts.ready;
        }
        if (cancelled) {
          return;
        }

        for (const page of wanted) {
          if (cancelled || cache.has(page.index)) {
            continue;
          }

          const text = createCanvasTexture(
            TEXT_TEXTURE_WIDTH,
            TEXT_TEXTURE_HEIGHT,
            (ctx, size) =>
              drawPageText(ctx, {
                text: page.text,
                pageNumber: page.index + 1,
                size,
                fontFamily,
              })
          );

          const url = asWebglImageUrl(page.imagePath);
          const loaded = url
            ? await loadImageTexture(url, { signal: controller.signal })
            : null;
          if (cancelled) {
            disposeTextures([text, loaded?.texture ?? null]);
            return;
          }
          if (loaded) {
            applyCoverFit(loaded.texture, loaded.aspect, PAGE_IMAGE_ASPECT);
          }

          cache.set(page.index, {
            index: page.index,
            text,
            image: loaded?.texture ?? null,
          });
          publish();
        }
      };

      void build();
    }

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [pages, centerIndex, radius, fontFamily]);

  // アンマウント時に全部返す。
  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      for (const face of cache.values()) {
        disposeTextures([face.text, face.image]);
      }
      cache.clear();
    };
  }, []);

  return faces;
}
