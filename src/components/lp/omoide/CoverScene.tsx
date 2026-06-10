"use client";

// Hand-drawn-ish SVG picture-book cover scenes + deterministic palette/scene
// pickers. Ported from the handoff (components/shelf-scene.jsx).

import type { CSSProperties } from "react";

// [bg-from, bg-to, paper, accent, title-color]
export const COVER_PALETTES: string[][] = [
  ["oklch(0.62 0.13 28)", "oklch(0.45 0.10 25)", "oklch(0.95 0.04 80)", "oklch(0.85 0.13 90)", "#fff"],
  ["oklch(0.58 0.12 150)", "oklch(0.36 0.08 160)", "oklch(0.93 0.05 90)", "oklch(0.80 0.14 80)", "#fff"],
  ["oklch(0.74 0.10 80)", "oklch(0.55 0.10 60)", "oklch(0.96 0.03 80)", "oklch(0.50 0.13 20)", "#26211a"],
  ["oklch(0.40 0.06 240)", "oklch(0.25 0.05 250)", "oklch(0.92 0.04 80)", "oklch(0.80 0.14 80)", "#fff"],
  ["oklch(0.58 0.10 20)", "oklch(0.32 0.06 12)", "oklch(0.95 0.03 70)", "oklch(0.85 0.13 90)", "#fff"],
  ["oklch(0.45 0.13 280)", "oklch(0.28 0.10 290)", "oklch(0.93 0.04 80)", "oklch(0.85 0.14 95)", "#fff"],
  ["oklch(0.70 0.13 60)", "oklch(0.50 0.12 40)", "oklch(0.96 0.03 75)", "oklch(0.30 0.05 15)", "#26211a"],
  ["oklch(0.50 0.10 200)", "oklch(0.30 0.08 215)", "oklch(0.92 0.04 80)", "oklch(0.85 0.13 90)", "#fff"],
  ["oklch(0.65 0.12 350)", "oklch(0.42 0.10 350)", "oklch(0.95 0.03 80)", "oklch(0.85 0.14 85)", "#fff"],
  ["oklch(0.55 0.10 140)", "oklch(0.32 0.06 150)", "oklch(0.95 0.04 80)", "oklch(0.85 0.13 85)", "#fff"],
];

const SCENE_BY_KEYWORD: [RegExp, string][] = [
  [/犬|しばいぬ|シバ|柴/, "dog"],
  [/桜|花/, "cherry"],
  [/プール|水|海/, "pool"],
  [/図書|本|しおり|手紙|ラブレター/, "books"],
  [/夏|太陽|夕陽|夕焼け/, "sun"],
  [/星|夜|月|空/, "night"],
  [/音楽|ピアノ|歌|終業/, "music"],
  [/弁当|卵|キッチン/, "bento"],
  [/ジャージ|陸上|走|体操/, "runner"],
  [/校|教室|黒板|理科|美術|保健|下駄/, "school"],
  [/雪|冬/, "snow"],
  [/山|旅行|遠足|バス/, "mountain"],
  [/犬|通学/, "dog"],
  [/工作|傘/, "umbrella"],
];

export function pickScene(title: string): string {
  for (const [re, id] of SCENE_BY_KEYWORD) {
    if (re.test(title)) return id;
  }
  const scenes = ["sun", "night", "cherry", "books", "school", "mountain"];
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) | 0;
  return scenes[Math.abs(h) % scenes.length];
}

// Generated cover illustrations, one per scene id (see scripts/generate-lp-shelf-covers.mjs).
const COVER_SCENE_IMAGES: Record<string, string> = {
  dog: "/lp/covers/dog.webp",
  cherry: "/lp/covers/cherry.webp",
  pool: "/lp/covers/pool.webp",
  books: "/lp/covers/books.webp",
  sun: "/lp/covers/sun.webp",
  night: "/lp/covers/night.webp",
  music: "/lp/covers/music.webp",
  bento: "/lp/covers/bento.webp",
  runner: "/lp/covers/runner.webp",
  school: "/lp/covers/school.webp",
  snow: "/lp/covers/snow.webp",
  mountain: "/lp/covers/mountain.webp",
  umbrella: "/lp/covers/umbrella.webp",
};

export function CoverScene({ id, w, h, p }: { id: string; w: number | string; h: number | string; p: string[] }) {
  const image = COVER_SCENE_IMAGES[id];
  if (image) {
    return <img src={image} alt="" style={{ width: w, height: h, objectFit: "cover", display: "block" }} />;
  }

  const ink = p[1];
  const fill = p[0];
  const hi = p[3];
  const paper = p[2];
  const common = {
    width: w,
    height: h,
    viewBox: "0 0 100 100",
    preserveAspectRatio: "xMidYMid meet",
    style: { display: "block" } as CSSProperties,
  };

  switch (id) {
    case "dog":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <rect width="100" height="55" fill={fill} opacity="0.25" />
          <ellipse cx="50" cy="100" rx="65" ry="32" fill={fill} />
          <circle cx="78" cy="22" r="9" fill={hi} />
          <ellipse cx="48" cy="72" rx="14" ry="9" fill={ink} />
          <circle cx="62" cy="64" r="8" fill={ink} />
          <polygon points="56,57 60,52 62,58" fill={ink} />
          <polygon points="68,57 64,52 66,58" fill={ink} />
          <rect x="38" y="78" width="3" height="8" fill={ink} />
          <rect x="54" y="78" width="3" height="8" fill={ink} />
          <path d="M 34 68 Q 28 60 32 56" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="64" cy="63" r="1" fill={paper} />
        </svg>
      );
    case "cherry":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <rect y="60" width="100" height="40" fill={fill} opacity="0.2" />
          <rect x="46" y="55" width="8" height="40" fill={ink} />
          <path d="M 50 55 L 30 38 M 50 50 L 70 32" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <circle cx="35" cy="35" r="18" fill={hi} />
          <circle cx="55" cy="28" r="20" fill={hi} opacity="0.9" />
          <circle cx="70" cy="40" r="16" fill={hi} />
          <circle cx="48" cy="42" r="14" fill={fill} opacity="0.6" />
          <circle cx="20" cy="55" r="2" fill={hi} />
          <circle cx="82" cy="62" r="2" fill={hi} />
          <circle cx="30" cy="70" r="1.5" fill={hi} />
        </svg>
      );
    case "pool":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <rect width="100" height="40" fill={hi} opacity="0.4" />
          <circle cx="78" cy="22" r="8" fill={hi} />
          <rect y="42" width="100" height="58" fill={fill} />
          <path d="M 0 50 Q 25 46 50 50 T 100 50" stroke={paper} strokeWidth="2" fill="none" opacity="0.7" />
          <path d="M 0 62 Q 25 58 50 62 T 100 62" stroke={paper} strokeWidth="2" fill="none" opacity="0.5" />
          <path d="M 0 76 Q 25 72 50 76 T 100 76" stroke={paper} strokeWidth="2" fill="none" opacity="0.4" />
          <line x1="0" y1="84" x2="100" y2="84" stroke={ink} strokeDasharray="4 3" strokeWidth="1.2" opacity="0.5" />
        </svg>
      );
    case "books":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <rect y="78" width="100" height="22" fill={fill} opacity="0.6" />
          <rect x="22" y="58" width="34" height="8" fill={hi} stroke={ink} strokeWidth="1.5" />
          <rect x="20" y="66" width="38" height="8" fill={fill} stroke={ink} strokeWidth="1.5" />
          <rect x="24" y="74" width="32" height="6" fill={hi} stroke={ink} strokeWidth="1.5" />
          <rect x="62" y="42" width="22" height="36" fill={ink} />
          <line x1="73" y1="42" x2="73" y2="78" stroke={paper} strokeWidth="1" />
          <line x1="68" y1="50" x2="78" y2="50" stroke={paper} strokeWidth="0.6" />
          <line x1="68" y1="54" x2="78" y2="54" stroke={paper} strokeWidth="0.6" />
          <circle cx="50" cy="20" r="14" fill={hi} opacity="0.4" />
          <circle cx="50" cy="20" r="6" fill={hi} />
        </svg>
      );
    case "sun":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <rect y="60" width="100" height="40" fill={fill} opacity="0.3" />
          <circle cx="50" cy="42" r="22" fill={hi} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
            const r1 = 27;
            const r2 = 36;
            const rad = (a * Math.PI) / 180;
            return (
              <line
                key={a}
                x1={50 + Math.cos(rad) * r1}
                y1={42 + Math.sin(rad) * r1}
                x2={50 + Math.cos(rad) * r2}
                y2={42 + Math.sin(rad) * r2}
                stroke={hi}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            );
          })}
          <ellipse cx="22" cy="30" rx="14" ry="6" fill={paper} stroke={ink} strokeWidth="1" />
          <ellipse cx="80" cy="60" rx="12" ry="5" fill={paper} stroke={ink} strokeWidth="1" />
        </svg>
      );
    case "night":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={ink} />
          <circle cx="62" cy="28" r="14" fill={hi} />
          <circle cx="68" cy="24" r="11" fill={ink} />
          {([[15, 20, 1.5], [30, 14, 1], [82, 50, 1.2], [22, 50, 1], [40, 38, 0.8], [88, 24, 0.9]] as const).map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} fill={paper} />
          ))}
          <path d="M 0 80 Q 30 70 50 76 T 100 78 L 100 100 L 0 100 Z" fill={fill} />
        </svg>
      );
    case "music":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          {[40, 47, 54, 61, 68].map((y) => (
            <line key={y} x1="8" y1={y} x2="92" y2={y} stroke={ink} strokeWidth="0.8" />
          ))}
          <ellipse cx="22" cy="54" rx="4" ry="3" fill={ink} transform="rotate(-18 22 54)" />
          <line x1="26" y1="54" x2="26" y2="34" stroke={ink} strokeWidth="1.2" />
          <ellipse cx="48" cy="47" rx="4" ry="3" fill={ink} transform="rotate(-18 48 47)" />
          <line x1="52" y1="47" x2="52" y2="27" stroke={ink} strokeWidth="1.2" />
          <ellipse cx="72" cy="58" rx="4" ry="3" fill={ink} transform="rotate(-18 72 58)" />
          <line x1="76" y1="58" x2="76" y2="38" stroke={ink} strokeWidth="1.2" />
          <line x1="26" y1="34" x2="76" y2="38" stroke={ink} strokeWidth="1.5" />
          <circle cx="14" cy="20" r="6" fill={hi} opacity="0.7" />
          <circle cx="84" cy="84" r="5" fill={hi} opacity="0.5" />
        </svg>
      );
    case "bento":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <rect x="14" y="38" width="72" height="44" fill={fill} stroke={ink} strokeWidth="2" rx="3" />
          <line x1="50" y1="38" x2="50" y2="82" stroke={ink} strokeWidth="1.5" />
          <rect x="18" y="42" width="28" height="36" fill={paper} />
          <circle cx="32" cy="60" r="4" fill={hi} />
          <rect x="54" y="44" width="28" height="8" fill={hi} />
          <rect x="54" y="56" width="28" height="8" fill={hi} opacity="0.7" />
          <rect x="54" y="68" width="28" height="10" fill={ink} opacity="0.4" />
          <line x1="22" y1="22" x2="84" y2="32" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <line x1="22" y1="28" x2="84" y2="38" stroke={ink} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "runner":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <rect y="65" width="100" height="35" fill={fill} opacity="0.5" />
          <line x1="0" y1="78" x2="100" y2="78" stroke={paper} strokeWidth="1" />
          <line x1="0" y1="86" x2="100" y2="86" stroke={paper} strokeWidth="1" />
          <circle cx="48" cy="35" r="6" fill={ink} />
          <line x1="48" y1="41" x2="46" y2="60" stroke={ink} strokeWidth="4" strokeLinecap="round" />
          <line x1="46" y1="60" x2="38" y2="72" stroke={ink} strokeWidth="4" strokeLinecap="round" />
          <line x1="46" y1="60" x2="56" y2="72" stroke={ink} strokeWidth="4" strokeLinecap="round" />
          <line x1="48" y1="46" x2="58" y2="42" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="48" y1="46" x2="42" y2="56" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="14" y1="40" x2="30" y2="40" stroke={hi} strokeWidth="2" />
          <line x1="10" y1="48" x2="26" y2="48" stroke={hi} strokeWidth="2" />
          <line x1="14" y1="56" x2="30" y2="56" stroke={hi} strokeWidth="2" />
        </svg>
      );
    case "school":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <rect y="68" width="100" height="32" fill={fill} opacity="0.4" />
          <rect x="20" y="40" width="60" height="40" fill={fill} stroke={ink} strokeWidth="2" />
          <polygon points="20,40 50,22 80,40" fill={ink} />
          <circle cx="50" cy="32" r="5" fill={paper} stroke={ink} strokeWidth="1.5" />
          <line x1="50" y1="32" x2="50" y2="29" stroke={ink} strokeWidth="1" />
          <line x1="50" y1="32" x2="52" y2="32" stroke={ink} strokeWidth="1" />
          {[28, 44, 60].map((x) => (
            <rect key={x} x={x} y="52" width="10" height="10" fill={hi} stroke={ink} strokeWidth="1" />
          ))}
          <rect x="46" y="68" width="8" height="14" fill={ink} />
        </svg>
      );
    case "snow":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={fill} opacity="0.3" />
          <rect width="100" height="100" fill={paper} opacity="0.2" />
          <ellipse cx="50" cy="100" rx="70" ry="28" fill={paper} stroke={ink} strokeWidth="1" />
          <polygon points="22,75 30,60 38,75" fill={ink} />
          <polygon points="22,68 30,55 38,68" fill={ink} />
          <polygon points="70,80 78,65 86,80" fill={ink} />
          {([[18, 18, 1.5], [42, 14, 1.2], [70, 22, 1.4], [88, 36, 1.2], [12, 38, 1], [58, 32, 1.3]] as const).map(([x, y, r], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r={r} fill={ink} opacity="0.6" />
              <line x1={x - r * 2} y1={y} x2={x + r * 2} y2={y} stroke={ink} strokeWidth="0.5" opacity="0.6" />
              <line x1={x} y1={y - r * 2} x2={x} y2={y + r * 2} stroke={ink} strokeWidth="0.5" opacity="0.6" />
            </g>
          ))}
        </svg>
      );
    case "mountain":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={hi} opacity="0.25" />
          <rect y="50" width="100" height="50" fill={paper} />
          <polygon points="0,60 30,28 50,55" fill={ink} />
          <polygon points="40,60 65,18 90,60" fill={fill} />
          <polygon points="60,28 65,18 70,28 67,30 63,30" fill={paper} />
          <circle cx="78" cy="24" r="7" fill={hi} />
          <line x1="0" y1="60" x2="100" y2="60" stroke={ink} strokeWidth="1" opacity="0.5" />
        </svg>
      );
    case "umbrella":
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          {[15, 30, 45, 60, 75, 88].map((x, i) => (
            <line key={i} x1={x} y1="8" x2={x - 3} y2="18" stroke={fill} strokeWidth="1.5" opacity="0.6" />
          ))}
          <path d="M 20 50 Q 50 25 80 50 Z" fill={ink} />
          <path d="M 20 50 Q 35 45 35 50" fill={hi} />
          <path d="M 35 50 Q 50 45 50 50" fill={paper} />
          <path d="M 50 50 Q 65 45 65 50" fill={hi} />
          <path d="M 65 50 Q 80 45 80 50" fill={paper} />
          <line x1="50" y1="50" x2="50" y2="82" stroke={ink} strokeWidth="2.5" />
          <path d="M 50 82 Q 50 88 56 88" stroke={ink} strokeWidth="2.5" fill="none" />
          <line x1="10" y1="92" x2="90" y2="92" stroke={ink} strokeWidth="1.5" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <rect width="100" height="100" fill={paper} />
          <circle cx="50" cy="50" r="28" fill={fill} />
          <circle cx="50" cy="50" r="14" fill={hi} />
        </svg>
      );
  }
}
