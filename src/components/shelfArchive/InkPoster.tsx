"use client";

import { useEffect, useId, useRef } from "react";
import styles from "./detailSheet.module.css";

const WIDTH = 474;
const HEIGHT = 664;
const MAX_RADIUS = 640;
const GROW_MS = 1250;
/** 紙が広がり始めてから、インクがにじみ始めるまで。 */
const START_DELAY_MS = 520;

/** にじみの起点（x, y, 遅れ ms）。y は 474×900 の原案から 474×664 へ縮めた値。 */
const BLOTS: ReadonlyArray<readonly [number, number, number]> = [
  [150, 243, 0],
  [340, 443, 120],
  [250, 89, 220],
  [90, 561, 300],
  [400, 184, 360],
  [260, 634, 420],
  [230, 347, 180],
];

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

interface Props {
  imagePath: string | null;
  title: string;
  label: string;
  cloth: string;
  foil: string;
  /** 変わるたびに、にじみを最初からやり直す。 */
  playKey: string;
  reducedMotion: boolean;
}

/**
 * 詳細シートの表紙。白い円をにじませた mask で表紙を切り抜き、インクが
 * 紙に染みるように絵が現れる。
 */
export default function InkPoster({ imagePath, title, label, cloth, foil, playKey, reducedMotion }: Props) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const circlesRef = useRef<Array<SVGCircleElement | null>>([]);

  useEffect(() => {
    const circles = circlesRef.current;
    const setRadius = (radius: (delay: number) => number) => {
      BLOTS.forEach(([, , delay], index) => {
        circles[index]?.setAttribute("r", radius(delay).toFixed(1));
      });
    };
    if (reducedMotion || typeof requestAnimationFrame === "undefined") {
      // 動きを減らす設定では、にじみ終わった状態から始める。
      setRadius(() => MAX_RADIUS);
      return;
    }
    setRadius(() => 0);
    const start = performance.now() + START_DELAY_MS;
    let frameId = 0;
    const frame = (now: number) => {
      const elapsed = now - start;
      setRadius((delay) => MAX_RADIUS * easeOutCubic(Math.min(1, Math.max(0, (elapsed - delay) / GROW_MS))));
      if (elapsed < GROW_MS + 420) {
        frameId = requestAnimationFrame(frame);
      }
    };
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, [playKey, reducedMotion]);

  return (
    <svg
      className={styles.poster}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
      data-testid="shelf-archive-poster"
    >
      <defs>
        <filter id={`${id}-ink`} x="-25%" y="-25%" width="150%" height="150%">
          <feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves={3} seed={7} result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={120} xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x={0} y={0} width={WIDTH} height={HEIGHT}>
          <g filter={`url(#${id}-ink)`}>
            {BLOTS.map(([cx, cy], index) => (
              <circle
                key={index}
                ref={(node) => {
                  circlesRef.current[index] = node;
                }}
                cx={cx}
                cy={cy}
                r={reducedMotion ? MAX_RADIUS : 0}
                fill="#fff"
              />
            ))}
          </g>
        </mask>
        <clipPath id={`${id}-clip`}>
          <rect width={WIDTH} height={HEIGHT} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-clip)`} mask={`url(#${id}-mask)`}>
        {imagePath ? (
          <image
            href={imagePath}
            x={0}
            y={0}
            width={WIDTH}
            height={HEIGHT}
            preserveAspectRatio="xMidYMid slice"
          />
        ) : (
          <>
            <rect width={WIDTH} height={HEIGHT} fill={cloth} />
            <rect x={40} y={48} width={WIDTH - 80} height={HEIGHT - 96} fill="none" stroke={foil} strokeOpacity={0.7} />
            <foreignObject x={64} y={120} width={WIDTH - 128} height={HEIGHT - 240}>
              <div
                style={{
                  display: "grid",
                  placeItems: "center",
                  height: "100%",
                  color: foil,
                  fontFamily: "var(--serif)",
                  fontWeight: 700,
                  fontSize: 34,
                  lineHeight: 1.5,
                  textAlign: "center",
                  overflowWrap: "anywhere",
                }}
              >
                {title}
              </div>
            </foreignObject>
          </>
        )}
      </g>
    </svg>
  );
}
