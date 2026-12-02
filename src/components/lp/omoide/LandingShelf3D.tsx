"use client";

// LP の 3D 本棚（LP 3D queue 2026-09-28, #4 / 9a・9b・9g）。
//
// サーバーと、WebGL の無い端末では、今までの CSS の本棚（fallback）をそのまま出す。
// WebGL がある端末だけ、棚が画面に近づいて手が空いたときに 3D の本棚を読み込み、
// レンダラーができた時点で CSS 版からフェードで切り替える。
// - three.js は重いので、ファーストビューの描画（LCP）には一切関わらせない。
// - 切り替えまでは CSS 版を見せ続け、空っぽの枠を見せない。
// - 高さは最初から 3D の舞台の分を確保し、切り替え後も CSS 版を（見えないまま）
//   残すので、切り替えの前後で下のコンテンツが動かない（CLS 0）。
// - 準備ができるまで 3D 側は inert（Tab でも読み上げでも届かない）。
//   一定時間たっても準備できないとき・例外が出たときは 3D を捨てて CSS 版に戻る。

import dynamic from "next/dynamic";
import {
  Component,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Shelf3DCard } from "@/components/shelf3d/Shelf3DExperience";
import type { Locale } from "./copy";
import { type BookData, samplePages, toShelf3DCards } from "./sampleShelf";

const Shelf3DExperience = dynamic(() => import("@/components/shelf3d/Shelf3DExperience"), {
  ssr: false,
  loading: () => null,
});

/** 3D が準備できるまで待つ上限。過ぎたら CSS 版のままにする。 */
const READY_TIMEOUT_MS = 15_000;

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

/** three.js / R3F 側の例外で LP 全体が落ちないようにする。 */
class Shelf3DBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface Props {
  /** サーバー描画と、WebGL が無いときに出す今までの CSS の本棚。 */
  fallback: ReactNode;
  books: readonly BookData[];
  locale: Locale;
  /** 読み上げ用の棚の名前。 */
  shelfName: string;
  autoAdvanceMs?: number;
  /** 3D の舞台の大きさ。 */
  stageClassName: string;
  /**
   * 最初から確保しておく高さ（3D の舞台と見出しの合計）。サーバー描画の時点で
   * この高さを取っておくので、3D に切り替わっても下のコンテンツが動かない。
   */
  reserveClassName: string;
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
  reserveClassName,
  stageHeader,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;

    let cancelIdle: (() => void) | undefined;
    // WebGL の判定（実際にコンテキストを作る）も、画面に近づいて手が空いてから。
    const start = () => {
      cancelIdle = whenIdle(() => {
        if (hasWebgl()) setMounted(true);
      });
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

  // 準備できないまま時間が過ぎたら 3D を捨てる（見えないまま残し続けない）。
  useEffect(() => {
    if (!mounted || ready || failed) return;
    const timer = window.setTimeout(() => setFailed(true), READY_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [mounted, ready, failed]);

  const cards: Shelf3DCard[] = useMemo(() => toShelf3DCards(books), [books]);
  const loadPages = useCallback(
    async (book: Shelf3DCard) => samplePages(book.id, books, locale),
    [books, locale]
  );
  const handleReady = useCallback(() => setReady(true), []);
  const handleError = useCallback(() => setFailed(true), []);

  const show3d = mounted && !failed;
  const on3d = show3d && ready;

  return (
    <div
      ref={rootRef}
      className={`lp-shelf3d ${reserveClassName}`}
      data-shelf3d-state={on3d ? "3d" : "css"}
    >
      {/* 3D に切り替わっても外さない（高さを保つため）。見えなくして、
          読み上げと Tab からも外す。 */}
      <div
        className="lp-shelf3d__layer lp-shelf3d__fallback"
        data-hidden={on3d ? "true" : "false"}
        aria-hidden={on3d ? true : undefined}
        inert={on3d ? true : undefined}
      >
        {fallback}
      </div>
      {show3d && (
        <div
          className="lp-shelf3d__layer lp-shelf3d__stage"
          data-ready={ready ? "true" : "false"}
          aria-hidden={ready ? undefined : true}
          inert={ready ? undefined : true}
        >
          <Shelf3DBoundary onError={handleError}>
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
              onContextLost={handleError}
            />
          </Shelf3DBoundary>
        </div>
      )}
    </div>
  );
}
