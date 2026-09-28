"use client";

// LP の 3D 本棚（LP 3D queue 2026-09-28, #4）。
//
// サーバーと、WebGL の無い端末では、今までの CSS の本棚（fallback）をそのまま出す。
// WebGL がある端末だけ、棚が画面に近づいて手が空いたときに 3D の本棚を読み込み、
// レンダラーができた時点で CSS 版からフェードで切り替える。
// - three.js は重いので、ファーストビューの描画（LCP）には一切関わらせない。
// - 切り替えまでは CSS 版を見せ続け、空っぽの枠を見せない。

import dynamic from "next/dynamic";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Shelf3DCard } from "@/components/shelf3d/Shelf3DExperience";
import type { Locale } from "./copy";
import { type BookData, samplePages, toShelf3DCards } from "./sampleShelf";

const Shelf3DExperience = dynamic(() => import("@/components/shelf3d/Shelf3DExperience"), {
  ssr: false,
  loading: () => null,
});

/** WebGL が使えるか。Shelf3DExperience の判定と同じもの（three.js を読み込まずに済むよう、ここに持つ）。 */
function hasWebgl(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ?? canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl");
    if (!gl) return false;
    (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function whenIdle(callback: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(callback, { timeout: 2500 });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = window.setTimeout(callback, 600);
  return () => window.clearTimeout(handle);
}

interface Props {
  /** サーバー描画と、WebGL が無いときに出す今までの CSS の本棚。 */
  fallback: ReactNode;
  books: readonly BookData[];
  locale: Locale;
  /** 読み上げ用の棚の名前。 */
  shelfName: string;
  autoAdvanceMs?: number;
  /** 3D の舞台の大きさ（CSS 版とほぼ同じ高さにしてレイアウトのずれを抑える）。 */
  stageClassName: string;
  /** 3D のときだけ棚の上に出すもの（例: クラスの切り替え）。CSS 版には出さない。 */
  stageHeader?: ReactNode;
}

export function LandingShelf3D({
  fallback,
  books,
  locale,
  shelfName,
  autoAdvanceMs,
  stageClassName,
  stageHeader,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || !hasWebgl()) return;

    let cancelIdle: (() => void) | undefined;
    const start = () => {
      cancelIdle = whenIdle(() => setMounted(true));
    };
    if (typeof IntersectionObserver === "undefined") {
      start();
      return () => cancelIdle?.();
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          start();
        }
      },
      { rootMargin: "300px" }
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelIdle?.();
    };
  }, []);

  const cards: Shelf3DCard[] = useMemo(() => toShelf3DCards(books), [books]);
  const loadPages = useCallback(
    async (book: Shelf3DCard) => samplePages(book.id, books, locale),
    [books, locale]
  );
  const handleReady = useCallback(() => setReady(true), []);

  return (
    <div ref={rootRef} className="lp-shelf3d" data-shelf3d-state={ready ? "3d" : "css"}>
      {!ready && <div className="lp-shelf3d__layer">{fallback}</div>}
      {mounted && (
        <div
          className="lp-shelf3d__layer lp-shelf3d__stage"
          data-ready={ready ? "true" : "false"}
          aria-hidden={ready ? undefined : true}
        >
          {stageHeader}
          <Shelf3DExperience
            demo
            shelfName={shelfName}
            books={cards}
            loadPages={loadPages}
            autoAdvanceMs={autoAdvanceMs}
            stageClassName={stageClassName}
            fallback={null}
            onReady={handleReady}
          />
        </div>
      )}
    </div>
  );
}
